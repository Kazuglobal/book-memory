import { describe, expect, it } from "vitest";
import {
  getShelfRows,
  getViewerPageLabel,
  getViewerSpread,
  getNextViewerPage,
  getPrevViewerPage,
  getSpreadNarrationText,
} from "@/lib/bookLayout";

describe("Book viewer desktop spreads", () => {
  it("shows the cover state before the first page", () => {
    expect(getViewerSpread(-1, 6, false)).toEqual({
      kind: "cover",
      leftIndex: null,
      rightIndex: null,
    });
  });

  it("normalizes the first desktop spread to pages 0 and 1", () => {
    expect(getViewerSpread(1, 6, false)).toEqual({
      kind: "spread",
      leftIndex: 0,
      rightIndex: 1,
    });
  });

  it("shows the last page alone when the page count is odd", () => {
    expect(getViewerSpread(4, 5, false)).toEqual({
      kind: "spread",
      leftIndex: 4,
      rightIndex: null,
    });
  });
});

describe("Book viewer navigation", () => {
  it("moves by two pages on desktop spreads", () => {
    expect(getNextViewerPage(-1, 6, false)).toBe(0);
    expect(getNextViewerPage(0, 6, false)).toBe(2);
    expect(getPrevViewerPage(2, false)).toBe(0);
    expect(getPrevViewerPage(0, false)).toBe(-1);
  });

  it("moves by one page on mobile", () => {
    expect(getNextViewerPage(-1, 6, true)).toBe(0);
    expect(getNextViewerPage(0, 6, true)).toBe(1);
    expect(getPrevViewerPage(1, true)).toBe(0);
  });

  it("formats page labels for spreads and mobile pages", () => {
    expect(getViewerPageLabel(-1, 6, false)).toBe("表紙");
    expect(getViewerPageLabel(0, 6, false)).toBe("1-2 / 6");
    expect(getViewerPageLabel(4, 5, false)).toBe("5 / 5");
    expect(getViewerPageLabel(2, 6, true)).toBe("3 / 6");
  });
});

describe("Shelf row grouping", () => {
  it("splits books into shelf rows of four by default", () => {
    const rows = getShelfRows([
      "a",
      "b",
      "c",
      "d",
      "e",
      "f",
      "g",
    ]);

    expect(rows).toEqual([
      ["a", "b", "c", "d"],
      ["e", "f", "g"],
    ]);
  });
});

describe("Spread narration", () => {
  it("reads left page narration before right page narration on desktop", () => {
    expect(
      getSpreadNarrationText(
        { narration: "ひだりのページ" },
        { narration: "みぎのページ" }
      )
    ).toBe("ひだりのページ みぎのページ");
  });

  it("skips missing narration and returns empty text when both pages are silent", () => {
    expect(getSpreadNarrationText({ narration: "ひだりだけ" }, null)).toBe(
      "ひだりだけ"
    );
    expect(getSpreadNarrationText(null, { narration: "みぎだけ" })).toBe(
      "みぎだけ"
    );
    expect(getSpreadNarrationText({ narration: "" }, { narration: "" })).toBe("");
  });
});
