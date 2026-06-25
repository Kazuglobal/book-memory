import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

describe("BookViewer layout", () => {
  it("keeps the spread viewport at the same minimum height as the cover", () => {
    const source = fs.readFileSync(
      path.join(process.cwd(), "src/components/BookViewer.tsx"),
      "utf8"
    );

    expect(source).toContain(
      "picture-book-spread rounded-[18px] overflow-hidden"
    );
  });

  it("anchors the page number at the bottom of each page body", () => {
    const source = fs.readFileSync(
      path.join(process.cwd(), "src/components/BookViewer.tsx"),
      "utf8"
    );

    expect(source).toContain('picture-book-sheet__body picture-book-sheet__body--serif flex h-full flex-col relative');
    expect(source).toContain('className="mt-auto pt-5 text-xs font-bold tracking-[0.25em] text-charcoal-light/50 font-serif"');
  });
});
