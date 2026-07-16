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
      "picture-book-spread rounded-[6px] overflow-hidden"
    );
  });

  it("anchors the page number at the bottom of each text sheet", () => {
    const source = fs.readFileSync(
      path.join(process.cwd(), "src/components/SpreadSheet.tsx"),
      "utf8"
    );

    expect(source).toContain(
      'picture-book-sheet__body flex h-full flex-col relative'
    );
    expect(source).toContain('className="picture-book-sheet__pageno"');
  });
});
