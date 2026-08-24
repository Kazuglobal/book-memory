import { access, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  BUNDLE_SCHEMA_VERSION,
  TABLES,
  TARGET_COLUMNS,
  assertOutsideRepository,
  parseCliArgs,
  readNdjson,
  selectTargetRow,
  sqlLiteral,
  tableRowDigest,
  validateTargetStorageKeys,
  verifyManifestIntegrity,
} from "./lib/cloudflare-migration.mjs";

const args = parseCliArgs(process.argv.slice(2));
if (typeof args.bundle !== "string") {
  throw new Error(
    "Usage: node scripts/build-d1-import.mjs --bundle <legacy-export-directory> [--out <sql-file>]"
  );
}

const bundleRoot = assertOutsideRepository(args.bundle);
const outputPath = assertOutsideRepository(
  typeof args.out === "string" ? args.out : path.join(bundleRoot, "d1-import.sql")
);
try {
  await access(outputPath);
  throw new Error(`Refusing to overwrite an existing D1 import: ${outputPath}`);
} catch (error) {
  if (error?.code !== "ENOENT") throw error;
}

const manifest = JSON.parse(await readFile(path.join(bundleRoot, "manifest.json"), "utf8"));
verifyManifestIntegrity(manifest);
if (manifest.schemaVersion !== BUNDLE_SCHEMA_VERSION) {
  throw new Error(`Unsupported migration bundle schema: ${manifest.schemaVersion}`);
}
if (!Array.isArray(manifest.blockers)) {
  throw new Error("Migration bundle manifest has no blocker list");
}
if (manifest.blockers.length > 0) {
  throw new Error(
    `Migration bundle has ${manifest.blockers.length} unresolved blocker(s); refusing to generate import SQL`
  );
}

const statements = [
  "-- Generated from an immutable legacy export. Import only into a fresh D1 database.",
  `-- Source snapshot: ${String(manifest.source?.snapshotId ?? "unknown").replaceAll("\n", " ")}`,
  "PRAGMA foreign_keys = ON;",
];
const deferredShelfPackLinks = [];

for (const table of TABLES) {
  const rows = await readNdjson(path.join(bundleRoot, "rows", `${table}.ndjson`));
  const expectedCount = manifest.tables?.[table]?.count;
  if (rows.length !== expectedCount) {
    throw new Error(
      `${table} row count changed after export: expected ${expectedCount}, found ${rows.length}`
    );
  }
  const actualDigest = tableRowDigest(table, rows);
  const expectedDigest = manifest.tables?.[table]?.rowDigest;
  if (typeof expectedDigest !== "string" || actualDigest !== expectedDigest) {
    throw new Error(
      `${table} row digest changed after export: expected ${expectedDigest ?? "missing"}, found ${actualDigest}`
    );
  }

  statements.push(`-- ${table}: ${rows.length} row(s)`);
  for (const sourceRow of rows) {
    const row = selectTargetRow(table, sourceRow);
    validateTargetStorageKeys(table, row);
    if (table === "Payment" && row.shelfPackId) {
      // The D1 BEFORE INSERT trigger claims a seat for live traffic. Historical
      // import must preserve the already-reconciled seatsUsed value instead.
      deferredShelfPackLinks.push({ paymentId: row.id, shelfPackId: row.shelfPackId });
      row.shelfPackId = null;
    }
    const columns = TARGET_COLUMNS[table];
    const encodedColumns = columns.map((column) => `"${column}"`).join(", ");
    const encodedValues = columns.map((column) => sqlLiteral(row[column])).join(", ");
    statements.push(
      `INSERT INTO "${table}" (${encodedColumns}) VALUES (${encodedValues});`
    );
  }
}

if (deferredShelfPackLinks.length > 0) {
  statements.push("-- Restore historical prepaid-pack links without replaying seat-claim triggers.");
  for (const link of deferredShelfPackLinks) {
    statements.push(
      `UPDATE "Payment" SET "shelfPackId" = ${sqlLiteral(link.shelfPackId)} WHERE "id" = ${sqlLiteral(link.paymentId)};`
    );
  }
}

statements.push(
  "PRAGMA foreign_key_check;",
  "-- Wrangler must report zero rows for foreign_key_check before this target is usable.",
  ""
);
await writeFile(outputPath, statements.join("\n"), {
  encoding: "utf8",
  mode: 0o600,
  flag: "wx",
});

console.log(`D1 import SQL written to ${outputPath}`);
console.log(`Statements: ${statements.filter((line) => line.endsWith(";")).length}`);
