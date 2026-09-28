import { spawnSync } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import path from "node:path";

// Seeds the *local* D1 database that `next dev` binds through
// initOpenNextCloudflareForDev (wrangler.jsonc top-level `omoide-ehon-db`).
// `--local` is hard-coded: this helper must never reach a remote database.
const WRANGLER = path.join(
  process.cwd(),
  "node_modules",
  "wrangler",
  "bin",
  "wrangler.js",
);
const DATABASE = "omoide-ehon-db";

// The dev server's workerd and this helper's `wrangler d1 execute` are two
// processes sharing one local SQLite file. When they collide (e.g. the shelf
// page polling every 3s while a test flips a row), wrangler reports the lock
// as an opaque "internal error; reference = …" instead of SQLITE_BUSY. Only
// that local-harness error is retried, a bounded number of times; any other
// failure (bad SQL, constraint violation) throws immediately.
const LOCAL_LOCK_RETRIES = 4;
const LOCAL_LOCK_BACKOFF_MS = 500;

function isLocalLockContention(output: string): boolean {
  return /"text":\s*"internal error; reference = /.test(output);
}

function sleepSync(ms: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

export function executeLocalD1<T = Record<string, unknown>>(sql: string): T[] {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return executeLocalD1Once<T>(sql);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (attempt >= LOCAL_LOCK_RETRIES || !isLocalLockContention(message)) {
        throw error;
      }
      sleepSync(LOCAL_LOCK_BACKOFF_MS * (attempt + 1));
    }
  }
}

function executeLocalD1Once<T>(sql: string): T[] {
  const result = spawnSync(
    process.execPath,
    [
      WRANGLER,
      "d1",
      "execute",
      DATABASE,
      "--local",
      "--json",
      "--command",
      sql,
    ],
    { encoding: "utf8", timeout: 60_000 },
  );
  if (result.status !== 0) {
    throw new Error(
      `wrangler d1 execute failed: ${result.stderr || result.stdout}`,
    );
  }
  const batches = JSON.parse(result.stdout) as Array<{ results: T[] }>;
  return batches.flatMap((batch) => batch.results);
}

export function isLocalD1Available(): boolean {
  try {
    executeLocalD1("SELECT 1 AS ok");
    return true;
  } catch {
    return false;
  }
}

/** CUID-shaped id so routes guarded by isValidId() accept it. */
export function testCuid(): string {
  const alphabet = "abcdefghijklmnopqrstuvwxyz0123456789";
  const bytes = randomBytes(24);
  return `c${Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join("")}`;
}

/** Only for fixed, test-generated values; never pass user input. */
export function sqlText(value: string): string {
  return `'${value.replaceAll("'", "''")}'`;
}

export const LOCAL_APP_PATTERN = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;

/** True when the app under test is the local dev server bound to local D1. */
export function isLocalApp(): boolean {
  return LOCAL_APP_PATTERN.test(
    process.env.E2E_BASE_URL ?? "http://localhost:3000",
  );
}

export interface SeededShelfBook {
  shelfId: string;
  shelfName: string;
  shelfShareUuid: string;
  joinToken: string;
  interviewId: string;
  bookId: string;
  bookTitle: string;
  authorName: string;
  /** Public share UUID, or null when the book has no public link. */
  shareUuid: string | null;
  cleanup: () => void;
}

export interface SeedShelfBookOptions {
  title?: string;
  authorName?: string;
  status?: "completed" | "partial" | "failed" | "generating";
  /** Adds the ShelfBook row (the book is displayed on the shelf). */
  onShelf?: boolean;
  /** Adds a public, far-future ShareLink. */
  publicShare?: boolean;
  /** YYYY-MM-DD, stored as a date-only UTC DateTime like the app does. */
  answerDeadline?: string | null;
  /** false: only the completed interview (the pre-checkout funnel state). */
  includeBook?: boolean;
  /** Number of answered interview questions (assistant + user turn pairs). */
  answeredTurns?: number;
  /** Adds a paid, non-pack Payment for the book with this email (recovery). */
  paymentEmail?: string | null;
}

/**
 * Seeds a shelf with one participant's book into *local* D1 — the same rows
 * processPayment leaves behind after a successful generation — without
 * Gemini or Stripe. Share links expire in 2099 so the fixture never goes
 * stale (the old `qa:book-data` seed expired on 2026-12-31).
 */
export function seedShelfWithBook(
  options: SeedShelfBookOptions = {},
): SeededShelfBook {
  const {
    title = `E2Eのおもいで ${Date.now()}`,
    authorName = "E2E Reader",
    status = "completed",
    onShelf = true,
    publicShare = true,
    answerDeadline = null,
    includeBook = true,
    answeredTurns = 3,
    paymentEmail = null,
  } = options;
  const now = new Date().toISOString();
  const shelfId = testCuid();
  const shelfName = `E2E本棚 ${Date.now()}`;
  const shelfShareUuid = randomUUID();
  const joinToken = randomUUID();
  const interviewId = testCuid();
  const bookId = testCuid();
  const shareUuid = includeBook && publicShare ? randomUUID() : null;
  const turnRows = Array.from({ length: answeredTurns }, (_, index) => [
    `INSERT INTO InterviewTurn (id, interviewId, turnIndex, role, content) VALUES (${sqlText(testCuid())}, ${sqlText(interviewId)}, ${index * 2}, 'assistant', ${sqlText(`質問${index + 1}`)})`,
    `INSERT INTO InterviewTurn (id, interviewId, turnIndex, role, content) VALUES (${sqlText(testCuid())}, ${sqlText(interviewId)}, ${index * 2 + 1}, 'user', ${sqlText(`回答${index + 1}：体育館でみんなと笑った日のこと。`)})`,
  ]).flat();
  const bookRows = includeBook
    ? [
        `INSERT INTO Book (id, interviewId, title, authorName, ownerTokenSalt, status, updatedAt) VALUES (${sqlText(bookId)}, ${sqlText(interviewId)}, ${sqlText(title)}, ${sqlText(authorName)}, ${sqlText(randomUUID())}, ${sqlText(status)}, ${sqlText(now)})`,
        `INSERT INTO Page (id, bookId, pageIndex, text, imageStatus) VALUES (${sqlText(testCuid())}, ${sqlText(bookId)}, 0, '夕暮れの体育館に、なつかしい声がひびきました。', 'failed')`,
        `INSERT INTO Page (id, bookId, pageIndex, text, imageStatus) VALUES (${sqlText(testCuid())}, ${sqlText(bookId)}, 1, '古いアルバムを開くと、忘れていた約束が光りました。', 'failed')`,
        ...(onShelf
          ? [
              `INSERT INTO ShelfBook (id, shelfId, bookId) VALUES (${sqlText(testCuid())}, ${sqlText(shelfId)}, ${sqlText(bookId)})`,
            ]
          : []),
        ...(shareUuid
          ? [
              `INSERT INTO ShareLink (id, bookId, uuid, isPublic, expiresAt) VALUES (${sqlText(testCuid())}, ${sqlText(bookId)}, ${sqlText(shareUuid)}, 1, '2099-12-31T00:00:00.000+00:00')`,
            ]
          : []),
        ...(paymentEmail
          ? [
              `INSERT INTO Payment (id, interviewId, email, illustrationStyle, plan, pageCount, amountYen, stripeSessionId, status, updatedAt, bookId) VALUES (${sqlText(testCuid())}, ${sqlText(interviewId)}, ${sqlText(paymentEmail)}, 'watercolor', 'light', 4, 1280, ${sqlText(`cs_test_e2e_${testCuid()}`)}, 'paid', ${sqlText(now)}, ${sqlText(bookId)})`,
            ]
          : []),
      ]
    : [];
  const deadlineSql = answerDeadline
    ? sqlText(`${answerDeadline}T00:00:00.000+00:00`)
    : "NULL";

  executeLocalD1(
    [
      `INSERT INTO Shelf (id, name, answerDeadline, joinToken, shareUuid, ownerTokenSalt) VALUES (${sqlText(shelfId)}, ${sqlText(shelfName)}, ${deadlineSql}, ${sqlText(joinToken)}, ${sqlText(shelfShareUuid)}, ${sqlText(randomUUID())})`,
      `INSERT INTO Interview (id, status, shelfId, authorName, ownerTokenSalt, updatedAt) VALUES (${sqlText(interviewId)}, 'completed', ${sqlText(shelfId)}, ${sqlText(authorName)}, ${sqlText(randomUUID())}, ${sqlText(now)})`,
      ...turnRows,
      ...bookRows,
    ].join("; "),
  );

  return {
    shelfId,
    shelfName,
    shelfShareUuid,
    joinToken,
    interviewId,
    bookId,
    bookTitle: title,
    authorName,
    shareUuid,
    cleanup: () =>
      executeLocalD1(
        [
          `DELETE FROM Payment WHERE interviewId = ${sqlText(interviewId)}`,
          `DELETE FROM ShelfBook WHERE shelfId = ${sqlText(shelfId)}`,
          `DELETE FROM Book WHERE interviewId = ${sqlText(interviewId)}`,
          `DELETE FROM Interview WHERE id = ${sqlText(interviewId)}`,
          `DELETE FROM ShelfPack WHERE shelfId = ${sqlText(shelfId)}`,
          `DELETE FROM Shelf WHERE id = ${sqlText(shelfId)}`,
        ].join("; "),
      ),
  };
}

/** Inserts a shelf pack (幹事まとめ払い) row for an existing shelf. */
export function insertShelfPack(
  shelfId: string,
  status: "pending" | "paid",
  seatsTotal = 2,
): string {
  const id = testCuid();
  executeLocalD1(
    `INSERT INTO ShelfPack (id, shelfId, plan, seatsTotal, amountYen, email, stripeSessionId, status, updatedAt) VALUES (${sqlText(id)}, ${sqlText(shelfId)}, 'light', ${seatsTotal}, ${1280 * seatsTotal}, 'organizer@example.com', ${sqlText(`cs_test_e2e_pack_${id}`)}, ${sqlText(status)}, ${sqlText(new Date().toISOString())})`,
  );
  return id;
}

export function setShelfPackStatus(packId: string, status: "pending" | "paid"): void {
  executeLocalD1(
    `UPDATE ShelfPack SET status = ${sqlText(status)}, updatedAt = ${sqlText(new Date().toISOString())} WHERE id = ${sqlText(packId)}`,
  );
}

/**
 * Clears this machine's *local* D1 rate-limit counters for the given scopes
 * (e.g. "shelf:create", "book:recover"). The production limits are real and
 * tight (3 shelves / 5 recoveries per 10 minutes per IP), so repeated local
 * runs would otherwise fail on the budget rather than on behavior.
 */
export function resetLocalRateLimits(scopes: string[]): void {
  executeLocalD1(
    scopes
      .map((scope) => `DELETE FROM RateLimitBucket WHERE "key" LIKE ${sqlText(`rate-limit:${scope}:%`)}`)
      .join("; "),
  );
}
