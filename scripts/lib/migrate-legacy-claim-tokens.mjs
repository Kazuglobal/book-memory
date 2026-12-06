import { createHash } from "node:crypto";

export const CHECKOUT_CLAIM_HASH_PREFIX = "sha256:";
export const CHECKOUT_CLAIM_TTL_MS = 6 * 60 * 60 * 1000;

const HASHED_VERIFIER_RE = /^sha256:[0-9a-f]{64}$/;
const TERMINAL_UNLINKED_CLAIM_STATUSES = new Set([
  "failed",
  "refunded",
  "paid_generation_failed",
  "paid_integrity_mismatch",
]);

const LEGACY_TOKEN_PREDICATE_SQL = `
  p."ownerClaimToken" IS NOT NULL
  AND NOT (
    length(p."ownerClaimToken") = 71
    AND substr(p."ownerClaimToken", 1, 7) = 'sha256:'
    AND substr(p."ownerClaimToken", 8) NOT GLOB '*[^0-9a-f]*'
  )
`.trim();

export const SELECT_LEGACY_CLAIM_TOKEN_ROWS_SQL = `
SELECT
  p."id" AS id,
  p."status" AS status,
  p."ownerClaimToken" AS ownerClaimToken,
  p."bookId" AS bookId,
  p."createdAt" AS createdAt,
  b."createdAt" AS bookCreatedAt
FROM "Payment" p
LEFT JOIN "Book" b ON b."id" = p."bookId"
WHERE ${LEGACY_TOKEN_PREDICATE_SQL}
ORDER BY p."createdAt" ASC;
`.trim();

export const COUNT_REMAINING_LEGACY_TOKENS_SQL = `
SELECT COUNT(*) AS remaining
FROM "Payment" p
WHERE ${LEGACY_TOKEN_PREDICATE_SQL};
`.trim();

export function hashCheckoutClaimToken(rawToken) {
  return `${CHECKOUT_CLAIM_HASH_PREFIX}${createHash("sha256").update(String(rawToken)).digest("hex")}`;
}

export function isHashedCheckoutClaimToken(value) {
  return typeof value === "string" && HASHED_VERIFIER_RE.test(value);
}

function parseDbTimestampMs(value) {
  if (value === null || value === undefined) return Number.NaN;
  if (value instanceof Date) return value.getTime();
  if (typeof value === "number" && Number.isFinite(value)) {
    return value > 1e12 ? value : value * 1000;
  }
  const str = String(value).trim();
  if (!str) return Number.NaN;
  if (/^\d+$/.test(str)) {
    const num = Number(str);
    return num > 1e12 ? num : num * 1000;
  }
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(?:\.\d+)?$/.test(str)) {
    return Date.parse(`${str.replace(" ", "T")}Z`);
  }
  return Date.parse(str);
}

/**
 * Classifies existing Payment rows with legacy plaintext ownerClaimToken values:
 * - Active pending payments and paid books within the 6h claim window are hashed
 *   in place to sha256:<hex> so existing ehon_checkout_claim_<sessionId> cookies
 *   keep working seamlessly after cutover.
 * - Expired linked books (>6h), terminal unlinked rows, and deleted-book paid rows
 *   (>6h) are cleared to NULL instead of carrying dead verifiers forward.
 */
export function planLegacyClaimTokenMigration(rows, now = Date.now()) {
  const toHash = [];
  const toClear = [];
  let alreadyHashed = 0;
  let skippedEmpty = 0;

  for (const row of rows) {
    const token = row?.ownerClaimToken;
    if (token === null || token === undefined) {
      skippedEmpty += 1;
      continue;
    }
    if (typeof token !== "string") {
      throw new Error("Legacy claim token migration encountered a non-string ownerClaimToken");
    }
    if (isHashedCheckoutClaimToken(token)) {
      alreadyHashed += 1;
      continue;
    }

    const id = String(row.id ?? "");
    if (!id) {
      throw new Error("Legacy claim token migration encountered a Payment row without id");
    }
    if (token.length === 0) {
      toClear.push({ id, previousToken: token });
      continue;
    }

    const status = String(row.status ?? "");
    const bookId = row.bookId ? String(row.bookId) : null;
    const bookCreatedMs = parseDbTimestampMs(row.bookCreatedAt);
    const paymentCreatedMs = parseDbTimestampMs(row.createdAt);

    const linkedBookExpired =
      bookId !== null &&
      Number.isFinite(bookCreatedMs) &&
      bookCreatedMs + CHECKOUT_CLAIM_TTL_MS < now;
    const unlinkedTerminal =
      bookId === null && TERMINAL_UNLINKED_CLAIM_STATUSES.has(status);
    const deletedBookPaidExpired =
      bookId === null &&
      status === "paid" &&
      Number.isFinite(paymentCreatedMs) &&
      paymentCreatedMs + CHECKOUT_CLAIM_TTL_MS < now;

    if (linkedBookExpired || unlinkedTerminal || deletedBookPaidExpired) {
      toClear.push({ id, previousToken: token });
    } else {
      toHash.push({
        id,
        previousToken: token,
        nextToken: hashCheckoutClaimToken(token),
      });
    }
  }

  return { toHash, toClear, alreadyHashed, skippedEmpty };
}

function sqlStringLiteral(value) {
  const str = String(value);
  if (str.includes("\0")) {
    throw new Error("Refusing to emit SQL string containing a NUL byte");
  }
  return `'${str.replace(/'/g, "''")}'`;
}

/**
 * Emits idempotent optimistic-CAS UPDATE statements so a concurrent rotation
 * or invalidation during cutover is never overwritten.
 */
export function buildLegacyClaimTokenSqlStatements(plan) {
  const statements = [];
  for (const item of plan.toHash) {
    statements.push(
      `UPDATE "Payment" SET "ownerClaimToken" = ${sqlStringLiteral(item.nextToken)} ` +
        `WHERE "id" = ${sqlStringLiteral(item.id)} AND "ownerClaimToken" = ${sqlStringLiteral(item.previousToken)};`
    );
  }
  for (const item of plan.toClear) {
    statements.push(
      `UPDATE "Payment" SET "ownerClaimToken" = NULL ` +
        `WHERE "id" = ${sqlStringLiteral(item.id)} AND "ownerClaimToken" = ${sqlStringLiteral(item.previousToken)};`
    );
  }
  return statements;
}
