import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { access, lstat, mkdir, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { spawnSync } from "node:child_process";
import {
  assertOutsideRepository,
  parseCliArgs,
  signManifest,
} from "./lib/cloudflare-migration.mjs";

const args = parseCliArgs(process.argv.slice(2));
const tier = args.tier;
if (
  (tier !== "staging" && tier !== "production") ||
  typeof args.out !== "string" ||
  typeof args["r2-remote"] !== "string"
) {
  throw new Error(
    "Usage: node scripts/backup-cloudflare-generation.mjs --tier staging|production --out <generation-dir-outside-repo> --r2-remote <rclone-remote:bucket>"
  );
}
if (tier === "production" && args["allow-production-read"] !== true) {
  throw new Error("Production backup requires --allow-production-read");
}

const outputRoot = assertOutsideRepository(args.out);
try {
  await access(outputRoot);
  throw new Error(`Refusing to overwrite an existing backup generation: ${outputRoot}`);
} catch (error) {
  if (error?.code !== "ENOENT") throw error;
}
await mkdir(path.join(outputRoot, "r2"), { recursive: true, mode: 0o700 });

function run(command, commandArgs, label) {
  const result = spawnSync(command, commandArgs, {
    cwd: process.cwd(),
    encoding: "utf8",
    windowsHide: true,
  });
  if (result.status !== 0) {
    const detail =
      String(result.stderr ?? "").trim() ||
      String(result.stdout ?? "").trim() ||
      (result.error instanceof Error ? result.error.message : "");
    throw new Error(`${label} failed: ${detail || "unknown command error"}`);
  }
  return result.stdout;
}

async function buildSha256Inventory(rootPath, currentPath = rootPath) {
  const entries = [];
  for (const directoryEntry of await readdir(currentPath, { withFileTypes: true })) {
    const filePath = path.join(currentPath, directoryEntry.name);
    const info = await lstat(filePath);
    if (info.isSymbolicLink()) {
      throw new Error(`R2 backup contains a symbolic link: ${filePath}`);
    }
    if (info.isDirectory()) {
      entries.push(...(await buildSha256Inventory(rootPath, filePath)));
      continue;
    }
    if (!info.isFile()) {
      throw new Error(`R2 backup contains a non-regular file: ${filePath}`);
    }
    entries.push({
      key: path.relative(rootPath, filePath).split(path.sep).join("/"),
      bytes: info.size,
      sha256: await hashFile(filePath),
    });
  }
  return entries.sort((left, right) => left.key.localeCompare(right.key));
}

function hashFile(filePath) {
  return new Promise((resolve, reject) => {
    const hash = createHash("sha256");
    const stream = createReadStream(filePath);
    stream.on("error", reject);
    stream.on("data", (chunk) => hash.update(chunk));
    stream.on("end", () => resolve(hash.digest("hex")));
  });
}

const databaseName =
  tier === "staging" ? "omoide-ehon-staging-db" : "omoide-ehon-production-db";
const expectedBucketName =
  tier === "staging" ? "omoide-ehon-staging-assets" : "omoide-ehon-production-assets";
if (!args["r2-remote"].endsWith(`:${expectedBucketName}`)) {
  throw new Error(`R2 remote must target the ${expectedBucketName} bucket`);
}
const wranglerScript = path.resolve("node_modules/wrangler/bin/wrangler.js");
const d1Path = path.join(outputRoot, "d1.sql");
run(
  process.execPath,
  [
    wranglerScript,
    "d1",
    "export",
    databaseName,
    "--env",
    tier,
    "--remote",
    "--output",
    d1Path,
  ],
  "D1 export"
);

run(
  "rclone",
  ["copy", args["r2-remote"], path.join(outputRoot, "r2"), "--immutable"],
  "R2 copy"
);
const inventory = await buildSha256Inventory(path.join(outputRoot, "r2"));
const inventoryPath = path.join(outputRoot, "r2-inventory.json");
await writeFile(inventoryPath, `${JSON.stringify(inventory, null, 2)}\n`, {
  encoding: "utf8",
  mode: 0o600,
  flag: "wx",
});

const manifest = signManifest({
  schemaVersion: 1,
  generationId: path.basename(outputRoot),
  tier,
  databaseName,
  r2Remote: args["r2-remote"],
  capturedAt: new Date().toISOString(),
  d1: { file: "d1.sql", sha256: await hashFile(d1Path) },
  r2: {
    directory: "r2",
    count: inventory.length,
    bytes: inventory.reduce((sum, entry) => sum + entry.bytes, 0),
    inventoryFile: "r2-inventory.json",
    inventorySha256: await hashFile(inventoryPath),
  },
});
await writeFile(path.join(outputRoot, "generation-manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`, {
  encoding: "utf8",
  mode: 0o600,
  flag: "wx",
});

console.log(
  `Backup generation ${manifest.generationId}: D1 + ${manifest.r2.count} R2 objects (${manifest.r2.bytes} bytes)`
);
