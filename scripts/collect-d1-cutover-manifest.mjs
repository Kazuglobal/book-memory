import { access, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  BUNDLE_SCHEMA_VERSION,
  TABLES,
  TARGET_COLUMNS,
  assertOutsideRepository,
  ownershipSummary,
  parseCliArgs,
  paymentSummary,
  shareSummary,
  shelfPackSummary,
  tableRowDigest,
  signManifest,
  validateTargetStorageKeys,
} from "./lib/cloudflare-migration.mjs";
import {
  assertAuthenticatedAccount,
  assertD1DatabaseIdentity,
  runJsonCommand,
} from "./lib/cloudflare-evidence.mjs";

const args = parseCliArgs(process.argv.slice(2));
const tier = args.tier;
if (tier !== "staging" && tier !== "production") {
  throw new Error(
    "Usage: node scripts/collect-d1-cutover-manifest.mjs --tier staging|production --account-id <cloudflare-account-id> --database-id <d1-id> --out <json-outside-repo>"
  );
}
if (tier === "production" && args["allow-production-read"] !== true) {
  throw new Error("Production inspection requires the explicit --allow-production-read flag");
}
if (typeof args.out !== "string") throw new Error("--out is required");
if (typeof args["database-id"] !== "string" || !args["database-id"].trim()) {
  throw new Error("--database-id is required to bind cutover evidence to an immutable D1 resource");
}
if (typeof args["account-id"] !== "string" || !args["account-id"].trim()) {
  throw new Error("--account-id is required to bind cutover evidence to an authenticated account");
}

const outputPath = assertOutsideRepository(args.out);
try {
  await access(outputPath);
  throw new Error(`Refusing to overwrite an existing D1 manifest: ${outputPath}`);
} catch (error) {
  if (error?.code !== "ENOENT") throw error;
}
await mkdir(path.dirname(outputPath), { recursive: true, mode: 0o700 });

const databaseName =
  tier === "staging" ? "omoide-ehon-staging-db" : "omoide-ehon-production-db";
const wranglerScript = path.resolve("node_modules/wrangler/bin/wrangler.js");
const accountId = args["account-id"].trim();
const databaseId = args["database-id"].trim();
const cloudflareEnv = { ...process.env, CLOUDFLARE_ACCOUNT_ID: accountId };

const whoami = runJsonCommand(process.execPath, [wranglerScript, "whoami", "--json"], {
  label: "Wrangler identity",
  cwd: process.cwd(),
  env: cloudflareEnv,
});
assertAuthenticatedAccount(whoami, accountId);

const d1Info = runJsonCommand(
  process.execPath,
  [wranglerScript, "d1", "info", databaseName, "--env", tier, "--json"],
  {
    label: "D1 resource identity",
    cwd: process.cwd(),
    env: cloudflareEnv,
  }
);
const verifiedD1 = assertD1DatabaseIdentity(d1Info, { databaseId, databaseName });

function query(sql) {
  const payload = runJsonCommand(
    process.execPath,
    [
      wranglerScript,
      "d1",
      "execute",
      databaseName,
      "--env",
      tier,
      "--remote",
      "--json",
      "--command",
      sql,
    ],
    {
      label: "Live D1 query",
      cwd: process.cwd(),
      env: cloudflareEnv,
    }
  );
  if (!Array.isArray(payload) || payload.some((part) => part.success !== true)) {
    throw new Error("D1 query returned an unsuccessful result");
  }
  return payload.flatMap((part) => part.results ?? []);
}

const rowsByTable = Object.fromEntries(
  TABLES.map((table) => {
    const columns = TARGET_COLUMNS[table].map((column) => `"${column}"`).join(", ");
    return [table, query(`SELECT ${columns} FROM "${table}" ORDER BY "id"`)];
  })
);
const payments = rowsByTable.Payment;
const shelves = rowsByTable.Shelf;
const interviews = rowsByTable.Interview;
const books = rowsByTable.Book;
const shares = rowsByTable.ShareLink;
const shelfPacks = rowsByTable.ShelfPack;
const objects = [
  ...interviews
    .filter((row) => row.previewStorageKey)
    .map((row) => ({ kind: "InterviewPreview", ownerId: row.id, key: row.previewStorageKey })),
  ...books
    .filter((row) => row.coverStorageKey)
    .map((row) => ({ kind: "BookCover", ownerId: row.id, key: row.coverStorageKey })),
  ...rowsByTable.Page
    .filter((row) => row.imageStorageKey)
    .map((row) => ({ kind: "Page", ownerId: row.id, key: row.imageStorageKey })),
].sort((left, right) => left.key.localeCompare(right.key));
const foreignKeyViolations = query("PRAGMA foreign_key_check");
const storageKeyViolations = [];
for (const table of ["Interview", "Book", "Page"]) {
  for (const row of rowsByTable[table]) {
    try {
      validateTargetStorageKeys(table, row);
    } catch (error) {
      storageKeyViolations.push({
        table,
        id: String(row.id),
        detail: error instanceof Error ? error.message : String(error),
      });
    }
  }
}

const manifest = signManifest({
  schemaVersion: BUNDLE_SCHEMA_VERSION,
  collectedAt: new Date().toISOString(),
  target: {
    system: "cloudflare-d1",
    tier,
    accountId,
    databaseName: verifiedD1.databaseName,
    databaseId: verifiedD1.databaseId,
    evidenceMethod: "wrangler-whoami+d1-info+live-d1-execute",
  },
  tables: Object.fromEntries(
    TABLES.map((table) => [
      table,
      { count: rowsByTable[table].length, rowDigest: tableRowDigest(table, rowsByTable[table]) },
    ])
  ),
  payments: paymentSummary(payments),
  ownership: ownershipSummary({ Shelf: shelves, Interview: interviews, Book: books }),
  shares: shareSummary(shares),
  shelfPacks: shelfPackSummary(shelfPacks, payments),
  objects: { count: objects.length, entries: objects },
  foreignKeyViolations,
  storageKeyViolations,
});

await writeFile(outputPath, `${JSON.stringify(manifest, null, 2)}\n`, {
  encoding: "utf8",
  mode: 0o600,
  flag: "wx",
});
console.log(`D1 cutover manifest written to ${outputPath}`);
console.log(`Foreign-key violations: ${foreignKeyViolations.length}`);
console.log(`Storage-key violations: ${storageKeyViolations.length}`);
if (
  foreignKeyViolations.length > 0 ||
  storageKeyViolations.length > 0 ||
  manifest.shelfPacks.invariantViolations.length > 0
) {
  process.exitCode = 2;
}
