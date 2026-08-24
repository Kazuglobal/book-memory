import { access, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  BUNDLE_SCHEMA_VERSION,
  TABLES,
  assertOutsideRepository,
  normalizeInventoryEntries,
  ownershipSummary,
  parseCliArgs,
  paymentSummary,
  sha256,
  signManifest,
  shareSummary,
  shelfPackSummary,
  tableRowDigest,
  transformLegacyRow,
  validateTargetStorageKeys,
  readVerifiedFileInsideRoot,
} from "./lib/cloudflare-migration.mjs";

const args = parseCliArgs(process.argv.slice(2));
if (typeof args.out !== "string") {
  throw new Error(
    "Usage: node scripts/export-legacy-postgres.mjs --out <directory-outside-repo> [--object-inventory <json> --source-objects <downloaded-object-root>]"
  );
}

const outputRoot = assertOutsideRepository(args.out);
try {
  await access(outputRoot);
  throw new Error(`Refusing to overwrite an existing migration bundle: ${outputRoot}`);
} catch (error) {
  if (error?.code !== "ENOENT") throw error;
}

const databaseUrl = process.env.LEGACY_DATABASE_URL?.trim();
if (!databaseUrl) {
  throw new Error("LEGACY_DATABASE_URL is required; DATABASE_URL is intentionally ignored");
}

let Client;
try {
  ({ Client } = await import("pg"));
} catch (error) {
  throw new Error("The pg package is required. Run npm install before exporting.", {
    cause: error,
  });
}

let sourceInventory = [];
if (typeof args["object-inventory"] === "string") {
  sourceInventory = normalizeInventoryEntries(
    JSON.parse(await readFile(path.resolve(args["object-inventory"]), "utf8"))
  );
}
const inventoryByKey = new Map(sourceInventory.map((entry) => [entry.key, entry]));
const sourceObjectsRoot =
  typeof args["source-objects"] === "string"
    ? assertOutsideRepository(args["source-objects"])
    : null;

await mkdir(path.join(outputRoot, "rows"), { recursive: true, mode: 0o700 });
await mkdir(path.join(outputRoot, "objects"), { recursive: true, mode: 0o700 });

const client = new Client({ connectionString: databaseUrl });
const rowsByTable = {};
const objectEntries = new Map();
const blockers = [];
let snapshot;

function normalizeObjectKey(value) {
  const key = String(value).replaceAll("\\", "/").replace(/^\/+/, "");
  if (!key || key.split("/").some((part) => part === ".." || part === ".")) {
    throw new Error(`Unsafe storage key in legacy data: ${value}`);
  }
  return key;
}

function recordLegacyObject(keyValue, kind, ownerId) {
  if (!keyValue) return;
  const key = normalizeObjectKey(keyValue);
  const existing = objectEntries.get(key);
  if (existing) {
    blockers.push({
      code: "DUPLICATE_STORAGE_KEY_REFERENCE",
      table: kind,
      id: ownerId,
      key,
      detail: `The key is already owned by ${existing.kind} ${existing.ownerId}.`,
    });
    return;
  }
  const inventory = inventoryByKey.get(key);
  if (!inventory) {
    blockers.push({
      code: "SOURCE_OBJECT_INVENTORY_REQUIRED",
      table: kind,
      id: ownerId,
      key,
      detail: "Export the source object store and rerun with --object-inventory.",
    });
  }
  objectEntries.set(key, {
    key,
    kind,
    ownerId,
    bytes: inventory?.bytes ?? null,
    sha256: inventory?.sha256 ?? null,
    bundlePath: `objects/${key}`,
  });
}

try {
  await client.connect();
  await client.query("BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY");
  const snapshotResult = await client.query(
    "SELECT pg_export_snapshot() AS snapshot_id, current_database() AS database_name, CURRENT_TIMESTAMP AS captured_at"
  );
  snapshot = snapshotResult.rows[0];

  for (const table of TABLES) {
    const result = await client.query(`SELECT * FROM "${table}" ORDER BY "id"`);
    const transformedRows = [];

    for (const sourceRow of result.rows) {
      const previewImage = table === "Interview" ? sourceRow.previewImage : null;
      const transformed = transformLegacyRow(table, sourceRow);
      delete transformed.previewImage;

      if (previewImage !== null && previewImage !== undefined) {
        if (!Buffer.isBuffer(previewImage)) {
          throw new Error(`Interview ${sourceRow.id} previewImage was not returned as bytea`);
        }
        const digest = sha256(previewImage);
        const key = `interviews/${sourceRow.id}/previews/legacy-${digest.slice(0, 24)}.png`;
        transformed.previewStorageKey = key;
        // The legacy database is an untrusted migration input. Validate the
        // record-bound key before using it as a filesystem path so a corrupt
        // stored ID cannot escape the bundle's objects directory.
        validateTargetStorageKeys(table, transformed);
        const filePath = path.join(outputRoot, "objects", ...key.split("/"));
        await mkdir(path.dirname(filePath), { recursive: true, mode: 0o700 });
        await writeFile(filePath, previewImage, { mode: 0o600, flag: "wx" });
        objectEntries.set(key, {
          key,
          kind: "InterviewPreview",
          ownerId: String(sourceRow.id),
          bytes: previewImage.byteLength,
          sha256: digest,
          bundlePath: `objects/${key}`,
        });
      }

      try {
        validateTargetStorageKeys(table, transformed);
      } catch (error) {
        blockers.push({
          code: "STORAGE_KEY_OWNER_MISMATCH",
          table,
          id: String(sourceRow.id),
          detail: error instanceof Error ? error.message : String(error),
        });
      }

      if (table === "Page") {
        recordLegacyObject(transformed.imageStorageKey, "Page", String(sourceRow.id));
        if (transformed.imagePath && !transformed.imageStorageKey) {
          blockers.push({
            code: "LEGACY_PUBLIC_IMAGE_PATH",
            table: "Page",
            id: String(sourceRow.id),
            detail: `Copy ${transformed.imagePath} to private R2 and set imageStorageKey before import.`,
          });
        }
      }
      if (table === "Book") {
        recordLegacyObject(transformed.coverStorageKey, "BookCover", String(sourceRow.id));
      }
      if (table === "Interview" && (previewImage === null || previewImage === undefined)) {
        recordLegacyObject(
          transformed.previewStorageKey,
          "InterviewPreview",
          String(sourceRow.id)
        );
      }

      transformedRows.push(transformed);
    }

    rowsByTable[table] = transformedRows;
    const ndjson = transformedRows.map((row) => JSON.stringify(row)).join("\n");
    await writeFile(path.join(outputRoot, "rows", `${table}.ndjson`), `${ndjson}${ndjson ? "\n" : ""}`, {
      encoding: "utf8",
      mode: 0o600,
      flag: "wx",
    });
  }

  await client.query("COMMIT");
} catch (error) {
  await client.query("ROLLBACK").catch(() => undefined);
  throw error;
} finally {
  await client.end().catch(() => undefined);
}

const objects = [...objectEntries.values()].sort((left, right) =>
  left.key.localeCompare(right.key)
);
for (const entry of objects) {
  if (
    !Number.isSafeInteger(entry.bytes) ||
    typeof entry.sha256 !== "string" ||
    !/^[a-f0-9]{64}$/i.test(entry.sha256)
  ) {
    continue;
  }
  const bundledPath = path.join(outputRoot, "objects", ...entry.key.split("/"));
  try {
    await access(bundledPath);
  } catch (error) {
    if (error?.code !== "ENOENT") throw error;
    if (!sourceObjectsRoot) {
      blockers.push({
        code: "SOURCE_OBJECT_BYTES_REQUIRED",
        table: entry.kind,
        id: entry.ownerId,
        key: entry.key,
        detail: "Download the source objects and rerun with --source-objects.",
      });
      continue;
    }
    const { bytes } = await readVerifiedFileInsideRoot(sourceObjectsRoot, entry.key, entry);
    await mkdir(path.dirname(bundledPath), { recursive: true, mode: 0o700 });
    await writeFile(bundledPath, bytes, { mode: 0o600, flag: "wx" });
  }
  await readVerifiedFileInsideRoot(path.join(outputRoot, "objects"), entry.key, entry);
}
const knownObjectBytes = objects.reduce(
  (sum, entry) => sum + (typeof entry.bytes === "number" ? entry.bytes : 0),
  0
);
const allObjectBytesKnown = objects.every((entry) => typeof entry.bytes === "number");

const manifest = signManifest({
  schemaVersion: BUNDLE_SCHEMA_VERSION,
  exportedAt: new Date().toISOString(),
  source: {
    system: "postgresql",
    databaseName: snapshot.database_name,
    snapshotId: snapshot.snapshot_id,
    capturedAt: new Date(snapshot.captured_at).toISOString(),
  },
  tables: Object.fromEntries(
    TABLES.map((table) => [
      table,
      {
        count: rowsByTable[table].length,
        rowDigest: tableRowDigest(table, rowsByTable[table]),
      },
    ])
  ),
  payments: paymentSummary(rowsByTable.Payment),
  ownership: ownershipSummary(rowsByTable),
  shares: shareSummary(rowsByTable.ShareLink),
  shelfPacks: shelfPackSummary(rowsByTable.ShelfPack, rowsByTable.Payment),
  objects: {
    count: objects.length,
    bytes: allObjectBytesKnown ? knownObjectBytes : null,
    entries: objects,
  },
  blockers,
});

await writeFile(path.join(outputRoot, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`, {
  encoding: "utf8",
  mode: 0o600,
  flag: "wx",
});

console.log(`Legacy export written to ${outputRoot}`);
console.log(`Rows: ${TABLES.reduce((sum, table) => sum + rowsByTable[table].length, 0)}`);
console.log(`Objects: ${objects.length}; blockers: ${blockers.length}`);
if (blockers.length > 0) {
  console.error("The bundle is evidence-only until every blocker in manifest.json is resolved.");
  process.exitCode = 2;
}
