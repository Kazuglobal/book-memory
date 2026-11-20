import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { existsSync, realpathSync } from "node:fs";
import { lstat, readFile, realpath } from "node:fs/promises";
import path from "node:path";

export const BUNDLE_SCHEMA_VERSION = 2;

export const TABLES = [
  "Shelf",
  "Interview",
  "InterviewTurn",
  "Book",
  "Page",
  "ShelfPack",
  "Payment",
  "RecoveryToken",
  "ShelfBook",
  "ShareLink",
  "BookLike",
  "BookComment",
];

export const TARGET_COLUMNS = {
  Shelf: [
    "id",
    "name",
    "eventDate",
    "answerDeadline",
    "description",
    "joinToken",
    "shareUuid",
    "ownerTokenSalt",
    "createdAt",
  ],
  Interview: [
    "id",
    "status",
    "shelfId",
    "authorName",
    "ownerTokenSalt",
    "previewStorageKey",
    "previewStyle",
    "previewGeneratedAt",
    "createdAt",
    "updatedAt",
  ],
  InterviewTurn: [
    "id",
    "interviewId",
    "turnIndex",
    "role",
    "content",
    "createdAt",
  ],
  Book: [
    "id",
    "interviewId",
    "title",
    "authorName",
    "ownerTokenSalt",
    "isLatest",
    "illustrationStyle",
    "status",
    "coverStorageKey",
    "coverStatus",
    "coverPrompt",
    "createdAt",
    "updatedAt",
  ],
  Page: [
    "id",
    "bookId",
    "pageIndex",
    "text",
    "imagePath",
    "imageStorageKey",
    "imageStatus",
    "createdAt",
  ],
  ShelfPack: [
    "id",
    "shelfId",
    "plan",
    "seatsTotal",
    "seatsUsed",
    "amountYen",
    "email",
    "stripeSessionId",
    "stripePaymentIntent",
    "status",
    "createdAt",
    "updatedAt",
  ],
  Payment: [
    "id",
    "interviewId",
    "email",
    "type",
    "illustrationStyle",
    "plan",
    "pageCount",
    "amountYen",
    "stripeSessionId",
    "stripePaymentIntent",
    "ownerClaimToken",
    "sourceBookId",
    "status",
    "shelfPackId",
    "createdAt",
    "updatedAt",
    "bookId",
  ],
  RecoveryToken: [
    "id",
    "jtiHash",
    "email",
    "expiresAt",
    "consumedAt",
    "createdAt",
  ],
  ShelfBook: ["id", "shelfId", "bookId", "createdAt"],
  ShareLink: ["id", "bookId", "uuid", "isPublic", "expiresAt", "createdAt"],
  BookLike: ["id", "bookId", "visitorIdHash", "createdAt"],
  BookComment: ["id", "bookId", "displayName", "body", "createdAt"],
};

const LEGACY_DEFAULTS = {
  Interview: { previewStorageKey: null },
  Book: {
    coverStorageKey: null,
    coverStatus: "pending",
    coverPrompt: null,
  },
};

export function parseCliArgs(argv) {
  const args = {};
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];
    if (!token.startsWith("--")) {
      throw new Error(`Unexpected argument: ${token}`);
    }
    const key = token.slice(2);
    const next = argv[index + 1];
    if (!next || next.startsWith("--")) {
      args[key] = true;
      continue;
    }
    args[key] = next;
    index += 1;
  }
  return args;
}

export function assertOutsideRepository(targetPath, repositoryPath = process.cwd()) {
  const target = path.resolve(targetPath);
  const repository = realpathSync(path.resolve(repositoryPath));
  const relative = path.relative(repository, target);
  if (relative === "" || (!relative.startsWith("..") && !path.isAbsolute(relative))) {
    throw new Error(
      `Customer-data artifacts must be written outside the repository: ${target}`
    );
  }

  // The final path normally does not exist yet. Resolve its closest existing
  // ancestor and reject any filesystem redirector (Unix symlink or Windows
  // junction/reparse point) before constructing the prospective canonical path.
  // A lexical `outside/link/new` spelling is not sufficient when `link` points
  // back into the repository.
  let existingAncestor = target;
  const missingSegments = [];
  while (!existsSync(existingAncestor)) {
    const parent = path.dirname(existingAncestor);
    if (parent === existingAncestor) {
      throw new Error(`Could not resolve an existing output-path ancestor: ${target}`);
    }
    missingSegments.unshift(path.basename(existingAncestor));
    existingAncestor = parent;
  }

  const canonicalAncestor = realpathSync(existingAncestor);
  const comparable = (value) =>
    process.platform === "win32" ? path.resolve(value).toLowerCase() : path.resolve(value);
  if (comparable(canonicalAncestor) !== comparable(existingAncestor)) {
    throw new Error(
      `Customer-data output path contains a symbolic link or reparse point: ${target}`
    );
  }

  const canonicalTarget = path.resolve(canonicalAncestor, ...missingSegments);
  const canonicalRelative = path.relative(repository, canonicalTarget);
  if (
    canonicalRelative === "" ||
    (!canonicalRelative.startsWith("..") && !path.isAbsolute(canonicalRelative))
  ) {
    throw new Error(
      `Customer-data artifacts must be written outside the repository: ${target}`
    );
  }
  return target;
}

export async function readVerifiedFileInsideRoot(rootPath, relativePath, expected) {
  const root = path.resolve(rootPath);
  const candidate = path.resolve(root, relativePath);
  const lexicalRelative = path.relative(root, candidate);
  if (lexicalRelative.startsWith("..") || path.isAbsolute(lexicalRelative)) {
    throw new Error(`File path escaped its allowed root: ${relativePath}`);
  }

  let component = root;
  for (const segment of lexicalRelative.split(path.sep).filter(Boolean)) {
    component = path.join(component, segment);
    const info = await lstat(component);
    if (info.isSymbolicLink()) {
      throw new Error(`File path contains a symbolic link: ${relativePath}`);
    }
  }

  const realRoot = await realpath(root);
  const filePath = await realpath(candidate);
  const realRelative = path.relative(realRoot, filePath);
  if (realRelative.startsWith("..") || path.isAbsolute(realRelative)) {
    throw new Error(`File real path escaped its allowed root: ${relativePath}`);
  }
  const info = await lstat(filePath);
  if (!info.isFile()) throw new Error(`Expected a regular file: ${relativePath}`);
  if (!Number.isSafeInteger(expected?.bytes) || info.size !== expected.bytes) {
    throw new Error(`File size mismatch: ${relativePath}`);
  }
  if (typeof expected?.sha256 !== "string" || !/^[a-f0-9]{64}$/i.test(expected.sha256)) {
    throw new Error(`File has no valid SHA-256 digest: ${relativePath}`);
  }
  const bytes = await readFile(filePath);
  if (sha256(bytes) !== expected.sha256.toLowerCase()) {
    throw new Error(`File SHA-256 mismatch: ${relativePath}`);
  }
  return { bytes, filePath };
}

export function toJsonSafe(value) {
  if (value === null || value === undefined) return value ?? null;
  if (value instanceof Date) return value.toISOString();
  if (Buffer.isBuffer(value)) return value.toString("base64");
  if (typeof value === "bigint") return value.toString();
  if (Array.isArray(value)) return value.map(toJsonSafe);
  if (typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([key, nested]) => [key, toJsonSafe(nested)])
    );
  }
  return value;
}

export function transformLegacyRow(table, sourceRow) {
  const defaults = LEGACY_DEFAULTS[table] ?? {};
  const row = { ...defaults, ...toJsonSafe(sourceRow) };

  if (table === "Payment" || table === "ShelfPack" || table === "RecoveryToken") {
    if (typeof row.email === "string") row.email = row.email.trim().toLowerCase();
  }

  return row;
}

export function selectTargetRow(table, sourceRow) {
  const columns = TARGET_COLUMNS[table];
  if (!columns) throw new Error(`Unsupported table: ${table}`);
  const transformed = transformLegacyRow(table, sourceRow);
  return Object.fromEntries(
    columns.map((column) => {
      if (!(column in transformed)) {
        throw new Error(`${table}.${column} is missing from the legacy export`);
      }
      return [column, transformed[column]];
    })
  );
}

export function sha256(buffer) {
  return createHash("sha256").update(buffer).digest("hex");
}

export function getManifestSigningKey(env = process.env) {
  const key = env.MIGRATION_MANIFEST_SIGNING_KEY?.trim();
  if (!key || key.length < 32 || /replace|placeholder|example/i.test(key)) {
    throw new Error(
      "MIGRATION_MANIFEST_SIGNING_KEY must be a non-placeholder operator secret with at least 32 characters"
    );
  }
  return key;
}

function manifestMac(unsignedManifest, key) {
  return createHmac("sha256", key)
    .update(JSON.stringify(unsignedManifest), "utf8")
    .digest("hex");
}

export function signManifest(manifest, key = getManifestSigningKey()) {
  const { integrity: _ignored, ...unsignedManifest } = manifest;
  return {
    ...unsignedManifest,
    integrity: {
      algorithm: "HMAC-SHA256",
      digest: manifestMac(unsignedManifest, key),
    },
  };
}

export function verifyManifestIntegrity(manifest, key = getManifestSigningKey()) {
  if (
    manifest?.integrity?.algorithm !== "HMAC-SHA256" ||
    typeof manifest.integrity.digest !== "string" ||
    !/^[a-f0-9]{64}$/i.test(manifest.integrity.digest)
  ) {
    throw new Error("Manifest is missing a valid HMAC-SHA256 integrity record");
  }
  const { integrity, ...unsignedManifest } = manifest;
  const expected = Buffer.from(manifestMac(unsignedManifest, key), "hex");
  const actual = Buffer.from(integrity.digest, "hex");
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
    throw new Error("Manifest HMAC-SHA256 verification failed");
  }
  return unsignedManifest;
}

export function sqlLiteral(value) {
  if (value === null || value === undefined) return "NULL";
  if (typeof value === "boolean") return value ? "1" : "0";
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new Error("Cannot encode a non-finite number");
    return String(value);
  }
  if (typeof value === "bigint") return value.toString();
  if (typeof value !== "string") {
    throw new Error(`Cannot encode SQL value of type ${typeof value}`);
  }
  if (value.includes("\0")) throw new Error("NUL bytes are not allowed in D1 text values");
  return `'${value.replaceAll("'", "''")}'`;
}

export async function readNdjson(filePath) {
  const body = await readFile(filePath, "utf8");
  if (!body.trim()) return [];
  return body
    .split(/\r?\n/u)
    .filter(Boolean)
    .map((line, index) => {
      try {
        return JSON.parse(line);
      } catch (error) {
        throw new Error(`Invalid NDJSON at ${filePath}:${index + 1}`, { cause: error });
      }
    });
}

export function paymentSummary(rows) {
  const byStatus = {};
  let amountYenTotal = 0;
  for (const row of rows) {
    const status = String(row.status);
    amountYenTotal += Number(row.amountYen);
    const current = byStatus[status] ?? { count: 0, amountYen: 0 };
    current.count += 1;
    current.amountYen += Number(row.amountYen);
    byStatus[status] = current;
  }
  return {
    count: rows.length,
    amountYenTotal,
    byStatus,
    rowDigest: digestRows(rows, [
      "id",
      "interviewId",
      "email",
      "type",
      "plan",
      "pageCount",
      "amountYen",
      "stripeSessionId",
      "stripePaymentIntent",
      "ownerClaimToken",
      "sourceBookId",
      "status",
      "shelfPackId",
      "bookId",
    ]),
  };
}

export function ownershipSummary(rowsByTable) {
  const summarize = (rows) => ({
    count: rows.length,
    withOwnerTokenSalt: rows.filter((row) => Boolean(row.ownerTokenSalt)).length,
    rowDigest: digestRows(rows, ["id", "ownerTokenSalt"]),
  });
  return {
    Shelf: summarize(rowsByTable.Shelf ?? []),
    Interview: summarize(rowsByTable.Interview ?? []),
    Book: summarize(rowsByTable.Book ?? []),
  };
}

export function shareSummary(rows, now = new Date()) {
  const cutoff = now.getTime();
  return {
    count: rows.length,
    publicCount: rows.filter((row) => Boolean(row.isPublic)).length,
    expiredCount: rows.filter((row) => new Date(row.expiresAt).getTime() <= cutoff).length,
    rowDigest: digestRows(rows, ["id", "bookId", "uuid", "isPublic", "expiresAt"]),
  };
}

export function shelfPackSummary(rows, payments) {
  const claimsByPack = new Map();
  for (const payment of payments) {
    if (!payment.shelfPackId || payment.status === "refunded") continue;
    claimsByPack.set(
      payment.shelfPackId,
      (claimsByPack.get(payment.shelfPackId) ?? 0) + 1
    );
  }
  const violations = rows
    .filter(
      (row) =>
        Number(row.seatsUsed) < 0 ||
        Number(row.seatsUsed) > Number(row.seatsTotal) ||
        Number(row.seatsUsed) !== (claimsByPack.get(row.id) ?? 0)
    )
    .map((row) => String(row.id));
  return {
    count: rows.length,
    rowDigest: digestRows(rows, [
      "id",
      "shelfId",
      "plan",
      "seatsTotal",
      "seatsUsed",
      "amountYen",
      "email",
      "stripeSessionId",
      "stripePaymentIntent",
      "status",
    ]),
    invariantViolations: violations,
  };
}

export function digestRows(rows, fields) {
  const canonicalRows = [...rows]
    .sort((left, right) => String(left.id).localeCompare(String(right.id)))
    .map((row) =>
      fields.map((field) => {
        const value = row[field];
        if (typeof value === "boolean") return value ? 1 : 0;
        if (value instanceof Date) return value.toISOString();
        return value ?? null;
      })
    );
  return sha256(Buffer.from(JSON.stringify(canonicalRows), "utf8"));
}

export function tableRowDigest(table, rows) {
  const columns = TARGET_COLUMNS[table];
  if (!columns) throw new Error(`Unsupported table: ${table}`);
  return digestRows(rows.map((row) => selectTargetRow(table, row)), columns);
}

// uploads/…: 持ち主がアップロードした写真の鍵（src/lib/storage/storageKey.ts と同じ形。
// アップロードごとに違う印 .{uploadId} が付く）。
const PAGE_STORAGE_KEY =
  /^books\/([A-Za-z0-9_-]+)\/(?:pages\/([A-Za-z0-9_-]+)|uploads\/pages\/([A-Za-z0-9_-]+)\.[A-Za-z0-9]{16,64})\.png$/;
const COVER_STORAGE_KEY =
  /^books\/([A-Za-z0-9_-]+)\/(?:cover|uploads\/cover\.[A-Za-z0-9]{16,64})\.png$/;
const PREVIEW_STORAGE_KEY =
  /^interviews\/([A-Za-z0-9_-]+)\/previews\/([A-Za-z0-9_-]+)\.png$/;

export function validateTargetStorageKeys(table, row) {
  if (table === "Page" && row.imageStorageKey) {
    const match = PAGE_STORAGE_KEY.exec(String(row.imageStorageKey));
    if (!match || match[1] !== String(row.bookId) || (match[2] ?? match[3]) !== String(row.id)) {
      throw new Error(`Page ${row.id} has an imageStorageKey for a different record`);
    }
  }
  if (table === "Book" && row.coverStorageKey) {
    const match = COVER_STORAGE_KEY.exec(String(row.coverStorageKey));
    if (!match || match[1] !== String(row.id)) {
      throw new Error(`Book ${row.id} has a coverStorageKey for a different record`);
    }
  }
  if (table === "Interview" && row.previewStorageKey) {
    const match = PREVIEW_STORAGE_KEY.exec(String(row.previewStorageKey));
    if (!match || match[1] !== String(row.id)) {
      throw new Error(`Interview ${row.id} has a previewStorageKey for a different record`);
    }
  }
}

export function normalizeInventoryEntries(value) {
  const rawEntries = Array.isArray(value) ? value : value?.entries;
  if (!Array.isArray(rawEntries)) {
    throw new Error("Object inventory must be an array or an object with an entries array");
  }
  const normalized = rawEntries.map((entry) => {
    const key = entry.key ?? entry.Key ?? entry.Path ?? entry.path;
    const bytes = entry.bytes ?? entry.Size ?? entry.size;
    const hashes = entry.Hashes ?? entry.hashes ?? {};
    const hash =
      entry.sha256 ??
      entry.SHA256 ??
      hashes.sha256 ??
      hashes.SHA256 ??
      hashes["SHA-256"] ??
      hashes["sha-256"] ??
      entry.hash ??
      null;
    if (typeof key !== "string" || !key) throw new Error("Inventory entry is missing a key");
    const normalizedKey = key.replaceAll("\\", "/");
    if (
      normalizedKey.startsWith("/") ||
      /^[A-Za-z]:\//.test(normalizedKey) ||
      normalizedKey.split("/").some((part) => !part || part === "." || part === "..")
    ) {
      throw new Error(`Inventory entry has an unsafe key: ${key}`);
    }
    if (!Number.isSafeInteger(Number(bytes)) || Number(bytes) < 0) {
      throw new Error(`Inventory entry has an invalid byte size: ${key}`);
    }
    if (typeof hash !== "string" || !/^[a-f0-9]{64}$/i.test(hash)) {
      throw new Error(`Inventory entry is missing a valid SHA-256 digest: ${key}`);
    }
    return {
      key: normalizedKey,
      bytes: Number(bytes),
      sha256: hash.toLowerCase(),
    };
  });

  const seen = new Set();
  for (const entry of normalized) {
    if (seen.has(entry.key)) {
      throw new Error(`Object inventory contains a duplicate key: ${entry.key}`);
    }
    seen.add(entry.key);
  }
  return normalized;
}
