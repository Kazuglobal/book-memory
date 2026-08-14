import { access, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  BUNDLE_SCHEMA_VERSION,
  assertOutsideRepository,
  normalizeInventoryEntries,
  parseCliArgs,
  sha256,
  signManifest,
} from "./lib/cloudflare-migration.mjs";
import {
  assertAuthenticatedAccount,
  assertR2BucketIdentity,
  assertRcloneRemoteAccount,
  runJsonCommand,
  runTextCommand,
} from "./lib/cloudflare-evidence.mjs";

const args = parseCliArgs(process.argv.slice(2));
const tier = args.tier;
if (
  (tier !== "staging" && tier !== "production") ||
  typeof args.out !== "string" ||
  typeof args["account-id"] !== "string" ||
  typeof args["r2-remote"] !== "string"
) {
  throw new Error(
    "Usage: node scripts/build-r2-cutover-manifest.mjs --tier staging|production --account-id <cloudflare-account-id> --r2-remote <rclone-remote-name> --out <json-outside-repo>"
  );
}
if (tier === "production" && args["allow-production-read"] !== true) {
  throw new Error("Production R2 evidence requires --allow-production-read");
}

const accountId = args["account-id"].trim();
const rcloneRemote = args["r2-remote"].trim();
if (!accountId) throw new Error("--account-id must not be empty");
if (!rcloneRemote || rcloneRemote.includes(":")) {
  throw new Error("--r2-remote must be a bare configured rclone remote name");
}

const outputPath = assertOutsideRepository(args.out);
try {
  await access(outputPath);
  throw new Error(`Refusing to overwrite an existing R2 manifest: ${outputPath}`);
} catch (error) {
  if (error?.code !== "ENOENT") throw error;
}

const bucketName =
  tier === "staging" ? "omoide-ehon-staging-assets" : "omoide-ehon-production-assets";
const wranglerScript = path.resolve("node_modules/wrangler/bin/wrangler.js");
const cloudflareEnv = { ...process.env, CLOUDFLARE_ACCOUNT_ID: accountId };
const whoami = runJsonCommand(process.execPath, [wranglerScript, "whoami", "--json"], {
  label: "Wrangler identity",
  cwd: process.cwd(),
  env: cloudflareEnv,
});
assertAuthenticatedAccount(whoami, accountId);

const bucketInfo = runJsonCommand(
  process.execPath,
  [wranglerScript, "r2", "bucket", "info", bucketName, "--env", tier, "--json"],
  {
    label: "R2 bucket identity",
    cwd: process.cwd(),
    env: cloudflareEnv,
  }
);
assertR2BucketIdentity(bucketInfo, bucketName);

const rcloneExecutable =
  typeof args.rclone === "string" && args.rclone.trim() ? args.rclone.trim() : "rclone";
const redactedConfig = runTextCommand(
  rcloneExecutable,
  ["config", "redacted", rcloneRemote],
  { label: "rclone remote identity", cwd: process.cwd() }
);
const rcloneEndpoint = assertRcloneRemoteAccount(redactedConfig, accountId);
const liveInventory = runJsonCommand(
  rcloneExecutable,
  [
    "lsjson",
    `${rcloneRemote}:${bucketName}`,
    "--recursive",
    "--files-only",
    "--hash",
    "--hash-type",
    "SHA-256",
  ],
  { label: "Live R2 inventory", cwd: process.cwd() }
);
const entries = normalizeInventoryEntries(liveInventory).sort((left, right) =>
  left.key.localeCompare(right.key)
);

const manifest = signManifest({
  schemaVersion: BUNDLE_SCHEMA_VERSION,
  collectedAt: new Date().toISOString(),
  target: {
    system: "cloudflare-r2",
    tier,
    accountId,
    bucketName,
    rcloneRemote,
    rcloneEndpoint,
    evidenceMethod: "wrangler-whoami+r2-bucket-info+live-rclone-lsjson",
  },
  objects: {
    count: entries.length,
    bytes: entries.reduce((sum, entry) => sum + entry.bytes, 0),
    rowDigest: sha256(Buffer.from(JSON.stringify(entries), "utf8")),
    entries,
  },
});

await mkdir(path.dirname(outputPath), { recursive: true, mode: 0o700 });
await writeFile(outputPath, `${JSON.stringify(manifest, null, 2)}\n`, {
  encoding: "utf8",
  mode: 0o600,
  flag: "wx",
});
console.log(`R2 cutover manifest written to ${outputPath}`);
console.log(`Tier=${tier} Bucket=${bucketName} Objects=${entries.length}`);
