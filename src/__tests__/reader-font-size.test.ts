import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { READER_FONT_SIZE_TEXT_CLASSNAMES } from "@/lib/readerFontSize";

describe("reader font size", () => {
  it("uses reader-specific classes with selectors that override the default paragraph size", () => {
    expect(READER_FONT_SIZE_TEXT_CLASSNAMES.small).toBe(
      "reader-font-size--small"
    );
    expect(READER_FONT_SIZE_TEXT_CLASSNAMES.large).toBe(
      "reader-font-size--large"
    );

    const css = fs.readFileSync(
      path.join(process.cwd(), "src/app/globals.css"),
      "utf8"
    );

    expect(css).toContain(
      ".picture-book-sheet__body p.reader-font-size--small"
    );
    expect(css).toContain(
      ".picture-book-sheet__body p.reader-font-size--large"
    );
    expect(css).toContain(
      ".mobile-book-page__caption p.reader-font-size--small"
    );
    expect(css).toContain(
      ".mobile-book-page__caption p.reader-font-size--large"
    );
  });
});
