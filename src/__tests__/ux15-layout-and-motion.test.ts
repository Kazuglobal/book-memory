import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const read = (relativePath: string) =>
  readFileSync(path.resolve(process.cwd(), relativePath), "utf8");

function extractMediaBlock(css: string, query: string): string {
  const headerIdx = css.indexOf(query);
  if (headerIdx < 0) return "";
  const openIdx = css.indexOf("{", headerIdx);
  if (openIdx < 0) return "";
  let depth = 0;
  for (let i = openIdx; i < css.length; i += 1) {
    if (css[i] === "{") depth += 1;
    else if (css[i] === "}") {
      depth -= 1;
      if (depth === 0) return css.slice(openIdx + 1, i);
    }
  }
  return "";
}

describe("UX-15 regressions (LP 3D CLS/context-loss and MemoryFlowScene 320px)", () => {
  it("omits flex gap-4 in demo mode on Shelf3DExperience so the sr-only list does not add a 16px CLS band", () => {
    const source = read("src/components/shelf3d/Shelf3DExperience.tsx");
    expect(source).toContain('className={demo ? "flex flex-col" : "flex flex-col gap-4"}');
  });

  it("stacks memory-flow slides in normal CSS Grid flow so height: auto expands on narrow screens", () => {
    const css = read("src/components/generation/memory-flow.css");

    // In-flow grid stacking ensures narrow viewports and 200% text zoom actually
    // expand the box instead of clipping inside a fixed height.
    expect(css).toMatch(/\.memory-flow\s*\{[^}]*display:\s*grid;/);
    expect(css).toMatch(/\.memory-flow__moment,\s*\.memory-flow__still\s*\{[^}]*grid-area:\s*1\s*\/\s*1;/);
    expect(css).not.toMatch(/\.memory-flow__moment,\s*\.memory-flow__still\s*\{[^}]*position:\s*absolute;/);

    const tabletBlock = extractMediaBlock(css, "@media (max-width: 600px)");
    expect(tabletBlock).toMatch(/height:\s*auto;/);
    expect(tabletBlock).toMatch(/min-height:\s*280px;/);

    const mobileBlock = extractMediaBlock(css, "@media (max-width: 420px)");
    expect(mobileBlock).toMatch(/min-height:\s*296px;/);
    expect(mobileBlock).toMatch(/font-size:\s*16px;/);

    const reducedMotionBlock = extractMediaBlock(css, "@media (prefers-reduced-motion: reduce)");
    expect(reducedMotionBlock).toMatch(/animation:\s*none;/);
  });
});
