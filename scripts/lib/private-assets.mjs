import fs from "node:fs";
import path from "node:path";

// Reject redirectors even when empty; customer assets never belong in public/.
export function assertNoPrivateAssets(root) {
  for (const prefix of ["books", "interviews"]) {
    const target = path.join(root, prefix);
    if (fs.lstatSync(target, { throwIfNoEntry: false }) || fs.lstatSync(root, { throwIfNoEntry: false })?.isSymbolicLink()) {
      throw new Error(`Private asset directory must not be published: ${target}`);
    }
  }
}
