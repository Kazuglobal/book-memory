import { readFile } from "node:fs/promises";
import path from "node:path";
import { spawnSync } from "node:child_process";
import {
  BUNDLE_SCHEMA_VERSION,
  assertOutsideRepository,
  parseCliArgs,
  readVerifiedFileInsideRoot,
  verifyManifestIntegrity,
} from "./lib/cloudflare-migration.mjs";
import { putVerifiedR2Object } from "./lib/cloudflare-evidence.mjs";

const args = parseCliArgs(process.argv.slice(2));
const tier = args.tier;
if (typeof args.bundle !== "string" || (tier !== "staging" && tier !== "production")) {
  throw new Error(
    "Usage: node scripts/upload-r2-bundle.mjs --bundle <legacy-bundle> --tier staging|production --fresh-bucket-ack"
  );
}
if (args["fresh-bucket-ack"] !== true) {
  throw new Error(
    "R2 put can replace an existing key. Use only a newly-created empty bucket and pass --fresh-bucket-ack."
  );
}
if (tier === "production" && args["allow-production-write"] !== true) {
  throw new Error("Production upload requires --allow-production-write");
}

const bundleRoot = assertOutsideRepository(args.bundle);
const manifest = JSON.parse(await readFile(path.join(bundleRoot, "manifest.json"), "utf8"));
verifyManifestIntegrity(manifest);
if (manifest.schemaVersion !== BUNDLE_SCHEMA_VERSION) {
  throw new Error(`Unsupported migration bundle schema: ${manifest.schemaVersion}`);
}
if (!Array.isArray(manifest.blockers) || manifest.blockers.length > 0) {
  throw new Error("The migration bundle has unresolved blockers");
}

const verified = [];
const seenKeys = new Set();
const objectsRoot = path.join(bundleRoot, "objects");
for (const entry of manifest.objects?.entries ?? []) {
  if (typeof entry.key !== "string" || seenKeys.has(entry.key)) {
    throw new Error(`Migration bundle has a missing or duplicate object key: ${entry.key}`);
  }
  seenKeys.add(entry.key);
  const relative = path.relative(objectsRoot, path.resolve(bundleRoot, entry.bundlePath));
  const normalizedRelative = relative.split(path.sep).join("/");
  if (
    relative.startsWith("..") ||
    path.isAbsolute(relative) ||
    normalizedRelative !== entry.key
  ) {
    throw new Error(`Object path escaped the migration bundle: ${entry.key}`);
  }
  const { bytes } = await readVerifiedFileInsideRoot(objectsRoot, entry.key, entry);
  verified.push({ ...entry, bytes });
}

const bucket =
  tier === "staging" ? "omoide-ehon-staging-assets" : "omoide-ehon-production-assets";
const wranglerScript = path.resolve("node_modules/wrangler/bin/wrangler.js");
for (const entry of verified) {
  putVerifiedR2Object({
    wranglerScript,
    bucket,
    key: entry.key,
    tier,
    bytes: entry.bytes,
    cwd: process.cwd(),
    spawn: spawnSync,
  });
}

console.log(`Uploaded ${verified.length} private object(s) to ${bucket}`);
