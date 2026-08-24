import { readFile } from "node:fs/promises";
import path from "node:path";
import {
  BUNDLE_SCHEMA_VERSION,
  TABLES,
  assertOutsideRepository,
  normalizeInventoryEntries,
  parseCliArgs,
  sha256,
  verifyManifestIntegrity,
} from "./lib/cloudflare-migration.mjs";

const args = parseCliArgs(process.argv.slice(2));
const tier = args.tier;
if (
  (tier !== "staging" && tier !== "production") ||
  typeof args.bundle !== "string" ||
  typeof args.d1 !== "string" ||
  typeof args.r2 !== "string" ||
  typeof args["account-id"] !== "string" ||
  typeof args["database-id"] !== "string"
) {
  throw new Error(
    "Usage: node scripts/reconcile-cloudflare-cutover.mjs --tier staging|production --account-id <id> --database-id <id> --bundle <legacy-bundle> --d1 <d1-manifest.json> --r2 <r2-manifest.json>"
  );
}
if (tier === "production" && args["allow-production-read"] !== true) {
  throw new Error("Production reconciliation requires --allow-production-read");
}

const source = JSON.parse(
  await readFile(path.join(assertOutsideRepository(args.bundle), "manifest.json"), "utf8")
);
const target = JSON.parse(await readFile(assertOutsideRepository(args.d1), "utf8"));
const r2Manifest = JSON.parse(await readFile(assertOutsideRepository(args.r2), "utf8"));
const r2Entries = normalizeInventoryEntries(r2Manifest.objects);
verifyManifestIntegrity(source);
verifyManifestIntegrity(target);
verifyManifestIntegrity(r2Manifest);
if (
  source.schemaVersion !== BUNDLE_SCHEMA_VERSION ||
  target.schemaVersion !== BUNDLE_SCHEMA_VERSION
) {
  throw new Error("Unsupported source or target manifest schema version");
}
if (r2Manifest.schemaVersion !== BUNDLE_SCHEMA_VERSION) {
  throw new Error("Unsupported R2 manifest schema version");
}

const failures = [];
function equal(label, actual, expected) {
  if (actual !== expected) {
    failures.push(`${label}: source=${JSON.stringify(expected)} target=${JSON.stringify(actual)}`);
  }
}

if (!Array.isArray(source.blockers) || source.blockers.length > 0) {
  failures.push(`source blockers: ${source.blockers?.length ?? "missing"}`);
}
if (!Array.isArray(target.foreignKeyViolations) || target.foreignKeyViolations.length > 0) {
  failures.push(
    `D1 foreign-key violations: ${target.foreignKeyViolations?.length ?? "missing"}`
  );
}
if (!Array.isArray(target.storageKeyViolations) || target.storageKeyViolations.length > 0) {
  failures.push(
    `D1 storage-key violations: ${target.storageKeyViolations?.length ?? "missing"}`
  );
}

const expectedDatabaseName =
  tier === "staging" ? "omoide-ehon-staging-db" : "omoide-ehon-production-db";
const expectedBucketName =
  tier === "staging" ? "omoide-ehon-staging-assets" : "omoide-ehon-production-assets";
equal("D1 target system", target.target?.system, "cloudflare-d1");
equal("D1 target tier", target.target?.tier, tier);
equal("D1 account id", target.target?.accountId, args["account-id"].trim());
equal("D1 database name", target.target?.databaseName, expectedDatabaseName);
equal("D1 database id", target.target?.databaseId, args["database-id"].trim());
equal(
  "D1 evidence method",
  target.target?.evidenceMethod,
  "wrangler-whoami+d1-info+live-d1-execute"
);
equal("R2 target system", r2Manifest.target?.system, "cloudflare-r2");
equal("R2 target tier", r2Manifest.target?.tier, tier);
equal("R2 account id", r2Manifest.target?.accountId, args["account-id"].trim());
equal("R2 bucket name", r2Manifest.target?.bucketName, expectedBucketName);
equal(
  "R2 evidence method",
  r2Manifest.target?.evidenceMethod,
  "wrangler-whoami+r2-bucket-info+live-rclone-lsjson"
);
equal(
  "R2 endpoint",
  r2Manifest.target?.rcloneEndpoint,
  `https://${args["account-id"].trim()}.r2.cloudflarestorage.com`
);

for (const table of TABLES) {
  equal(
    `${table} row count`,
    Number(target.tables?.[table]?.count),
    Number(source.tables?.[table]?.count)
  );
  equal(
    `${table} full-row digest`,
    target.tables?.[table]?.rowDigest,
    source.tables?.[table]?.rowDigest
  );
}

equal("payment count", target.payments?.count, source.payments?.count);
equal(
  "payment amountYen total",
  target.payments?.amountYenTotal,
  source.payments?.amountYenTotal
);
equal("payment row digest", target.payments?.rowDigest, source.payments?.rowDigest);
for (const status of new Set([
  ...Object.keys(source.payments?.byStatus ?? {}),
  ...Object.keys(target.payments?.byStatus ?? {}),
])) {
  equal(
    `payment ${status} count`,
    target.payments?.byStatus?.[status]?.count ?? 0,
    source.payments?.byStatus?.[status]?.count ?? 0
  );
  equal(
    `payment ${status} amount`,
    target.payments?.byStatus?.[status]?.amountYen ?? 0,
    source.payments?.byStatus?.[status]?.amountYen ?? 0
  );
}

for (const table of ["Shelf", "Interview", "Book"]) {
  equal(
    `${table} ownership count`,
    target.ownership?.[table]?.withOwnerTokenSalt,
    source.ownership?.[table]?.withOwnerTokenSalt
  );
  equal(
    `${table} ownership digest`,
    target.ownership?.[table]?.rowDigest,
    source.ownership?.[table]?.rowDigest
  );
}
equal("share count", target.shares?.count, source.shares?.count);
equal("public share count", target.shares?.publicCount, source.shares?.publicCount);
equal("share row digest", target.shares?.rowDigest, source.shares?.rowDigest);
equal("shelf-pack row digest", target.shelfPacks?.rowDigest, source.shelfPacks?.rowDigest);
if ((source.shelfPacks?.invariantViolations?.length ?? -1) !== 0) {
  failures.push("source shelf-pack invariants are not clean");
}
if ((target.shelfPacks?.invariantViolations?.length ?? -1) !== 0) {
  failures.push("target shelf-pack invariants are not clean");
}

function uniqueMap(label, entries) {
  const map = new Map();
  for (const entry of entries) {
    if (map.has(entry.key)) failures.push(`${label} duplicate object key: ${entry.key}`);
    map.set(entry.key, entry);
  }
  return map;
}

const sourceObjects = uniqueMap("source", normalizeInventoryEntries(source.objects));
const targetObjectEntries = target.objects?.entries ?? [];
const targetObjectKeys = new Set(
  targetObjectEntries.map((entry) => entry.key)
);
const r2Objects = uniqueMap("R2", r2Entries);

equal("D1 object reference count", targetObjectEntries.length, source.objects?.count);
equal("D1 declared object count", target.objects?.count, targetObjectEntries.length);
equal("D1 object-key count", targetObjectKeys.size, sourceObjects.size);
equal("R2 declared object count", r2Manifest.objects?.count, r2Entries.length);
equal("R2 object count", r2Objects.size, sourceObjects.size);
equal(
  "R2 declared total bytes",
  r2Manifest.objects?.bytes,
  r2Entries.reduce((sum, entry) => sum + entry.bytes, 0)
);
equal(
  "R2 inventory digest",
  r2Manifest.objects?.rowDigest,
  sha256(
    Buffer.from(
      JSON.stringify([...r2Entries].sort((left, right) => left.key.localeCompare(right.key))),
      "utf8"
    )
  )
);
for (const [key, expected] of sourceObjects) {
  if (!targetObjectKeys.has(key)) failures.push(`D1 missing object key: ${key}`);
  const actual = r2Objects.get(key);
  if (!actual) {
    failures.push(`R2 missing object: ${key}`);
    continue;
  }
  equal(`R2 bytes ${key}`, actual.bytes, expected.bytes);
  equal(`R2 sha256 ${key}`, actual.sha256, expected.sha256);
}
for (const key of targetObjectKeys) {
  if (!sourceObjects.has(key)) failures.push(`D1 has unexpected object key: ${key}`);
}
for (const key of r2Objects.keys()) {
  if (!sourceObjects.has(key)) failures.push(`R2 has unexpected object: ${key}`);
}

const sourceBytes = [...sourceObjects.values()].reduce(
  (sum, entry) => sum + Number(entry.bytes),
  0
);
const targetBytes = [...r2Objects.values()].reduce(
  (sum, entry) => sum + Number(entry.bytes),
  0
);
equal("R2 total bytes", targetBytes, sourceBytes);

if (failures.length > 0) {
  console.error(`CUTOVER RECONCILIATION FAILED (${failures.length})`);
  for (const failure of failures) console.error(`- ${failure}`);
  process.exitCode = 1;
} else {
  console.log("CUTOVER RECONCILIATION OK");
  console.log(
    `Tables=${TABLES.length} Payments=${source.payments.count} Objects=${sourceObjects.size} Bytes=${sourceBytes}`
  );
}
