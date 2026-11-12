// UX-R06: three r183 deprecates PCFSoftShadowMap — what `shadows` (true)
// selects — and already falls back to PCFShadowMap, logging a warning on
// every 3D shelf. "percentage" asks for PCFShadowMap directly: same render.
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

describe("3D shelf shadows", () => {
  it("asks for PCFShadowMap instead of the deprecated soft variant", () => {
    const source = fs.readFileSync(path.join(process.cwd(), "src/components/shelf3d/ShelfCanvas.tsx"), "utf8");
    // Whole-line matches, so a commented-out prop does not count.
    expect(source).toMatch(/^\s*shadows="percentage"\s*$/m);
    expect(source).not.toMatch(/^\s*shadows(\s*=\s*\{\s*true\s*\})?\s*$/m);
  });
});
