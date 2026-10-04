import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Preserve every byte outside public/ before removing a static duplicate.
// Existing different bytes or filesystem redirectors fail closed.
export function quarantineLegacyImages(appRoot) {
  const root = fs.realpathSync(appRoot);
  let count = 0;
  function ensureDirectory(dir) {
    const parent = path.dirname(dir);
    if (dir === root) return;
    if (!dir.startsWith(`${root}${path.sep}`)) throw new Error("Path outside app root");
    ensureDirectory(parent);
    const stat = fs.lstatSync(dir, { throwIfNoEntry: false });
    if (stat?.isSymbolicLink() || (stat && !stat.isDirectory())) throw new Error("Unsafe directory");
    if (!stat) fs.mkdirSync(dir);
  }
  function walk(source, destination) {
    const stat = fs.lstatSync(source, { throwIfNoEntry: false });
    if (!stat) return;
    if (stat.isSymbolicLink()) throw new Error("Refusing symbolic link in legacy assets");
    if (stat.isDirectory()) {
      for (const entry of fs.readdirSync(source)) walk(path.join(source, entry), path.join(destination, entry));
      fs.rmdirSync(source);
      return;
    }
    if (!stat.isFile()) throw new Error("Unsupported legacy asset type");
    ensureDirectory(path.dirname(destination));
    const target = fs.lstatSync(destination, { throwIfNoEntry: false });
    if (target?.isSymbolicLink() || (target && !target.isFile())) throw new Error("Unsafe destination");
    const bytes = fs.readFileSync(source);
    if (!target) fs.writeFileSync(destination, bytes, { flag: "wx" });
    if (!bytes.equals(fs.readFileSync(destination))) throw new Error("Legacy asset conflict; originals preserved");
    fs.unlinkSync(source);
    count += 1;
  }
  const publicRoot = path.join(root, "public");
  if (fs.lstatSync(publicRoot, { throwIfNoEntry: false })?.isSymbolicLink()) throw new Error("Unsafe public directory");
  for (const prefix of ["books", "interviews"]) {
    walk(path.join(publicRoot, prefix), path.join(root, "storage", "legacy-public", prefix));
  }
  return count;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const appRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  console.log(`Preserved ${quarantineLegacyImages(appRoot)} legacy assets in storage/legacy-public/`);
}
