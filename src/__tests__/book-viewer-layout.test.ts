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
      'picture-book-spread ${isMobile ? "picture-book-spread--mobile" : ""} min-h-[420px] sm:min-h-[560px]'
    );
  });

  it("anchors the page number at the bottom of each page body", () => {
    const source = fs.readFileSync(
      path.join(process.cwd(), "src/components/BookViewer.tsx"),
      "utf8"
    );

    expect(source).toContain('className="picture-book-sheet__body flex h-full flex-col"');
    expect(source).toContain('className="mt-auto pt-5 text-xs font-bold tracking-[0.25em] text-charcoal-light/70"');
  });
});
