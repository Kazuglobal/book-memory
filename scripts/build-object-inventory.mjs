import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { access, lstat, mkdir, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { assertOutsideRepository, parseCliArgs } from "./lib/cloudflare-migration.mjs";

const args = parseCliArgs(process.argv.slice(2));
if (typeof args.root !== "string" || typeof args.out !== "string") {
  throw new Error(
    "Usage: node scripts/build-object-inventory.mjs --root <downloaded-object-root-outside-repo> --out <inventory-json-outside-repo>"
  );
}
const root = assertOutsideRepository(args.root);
const outputPath = assertOutsideRepository(args.out);
try {
  await access(outputPath);
  throw new Error(`Refusing to overwrite an existing object inventory: ${outputPath}`);
} catch (error) {
  if (error?.code !== "ENOENT") throw error;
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

async function walk(currentPath = root) {
  const entries = [];
  for (const directoryEntry of await readdir(currentPath, { withFileTypes: true })) {
    const filePath = path.join(currentPath, directoryEntry.name);
    const info = await lstat(filePath);
    if (info.isSymbolicLink()) throw new Error(`Object root contains a symlink: ${filePath}`);
    if (info.isDirectory()) {
      entries.push(...(await walk(filePath)));
      continue;
    }
    if (!info.isFile()) throw new Error(`Object root contains a non-regular file: ${filePath}`);
    entries.push({
      key: path.relative(root, filePath).split(path.sep).join("/"),
      bytes: info.size,
      sha256: await hashFile(filePath),
    });
  }
  return entries;
}

const entries = (await walk()).sort((left, right) => left.key.localeCompare(right.key));
await mkdir(path.dirname(outputPath), { recursive: true, mode: 0o700 });
await writeFile(outputPath, `${JSON.stringify({ entries }, null, 2)}\n`, {
  encoding: "utf8",
  mode: 0o600,
  flag: "wx",
});
console.log(`Object inventory written to ${outputPath}`);
console.log(`Objects=${entries.length} Bytes=${entries.reduce((sum, entry) => sum + entry.bytes, 0)}`);
