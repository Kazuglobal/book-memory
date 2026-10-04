import path from "node:path";
import fs from "node:fs";
import { assertNoPrivateAssets } from "./lib/private-assets.mjs";

assertNoPrivateAssets(path.resolve("public"));
if (process.argv.includes("--built")) {
  if (!fs.statSync(path.resolve(".open-next/assets"), { throwIfNoEntry: false })?.isDirectory()) {
    throw new Error("Worker assets have not been built");
  }
  assertNoPrivateAssets(path.resolve(".open-next/assets"));
}
console.log("OK   no private images in public assets");
