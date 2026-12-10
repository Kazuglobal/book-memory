import { describe, expect, it } from "vitest";
import {
  getShelfRows,
  getSpreadSheets,
  getViewerPageLabel,
  getViewerSpread,
  getNextViewerPage,
  getPrevViewerPage,
  getViewerPageStep,
  getViewerTurnSpec,
  PROFILE_PAGE,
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

  it.each([true, false])("puts an end profile after every story page (mobile=%s)", (mobile) => {
    const lastStoryPage = mobile ? 5 : 4;
    expect(getViewerPageStep(lastStoryPage, 1, 6, mobile, "end")).toBe(PROFILE_PAGE);
    expect(getViewerPageStep(PROFILE_PAGE, -1, 6, mobile, "end")).toBe(lastStoryPage);
    expect(getViewerPageStep(PROFILE_PAGE, 1, 6, mobile, "end")).toBe(PROFILE_PAGE);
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

describe("Spread sheet alternation", () => {
  it("puts text left and illustration right on even spreads", () => {
    expect(getSpreadSheets(0, 6)).toEqual({
      left: { mode: "text", pageIndex: 0 },
      right: { mode: "image", pageIndex: 1 },
    });
    expect(getSpreadSheets(4, 6)).toEqual({
      left: { mode: "text", pageIndex: 4 },
      right: { mode: "image", pageIndex: 5 },
    });
  });

  it("mirrors odd spreads with the illustration on the left", () => {
    expect(getSpreadSheets(2, 6)).toEqual({
      left: { mode: "image", pageIndex: 3 },
      right: { mode: "text", pageIndex: 2 },
    });
  });

  it("closes with a blank sheet when the final spread has no illustration page", () => {
    expect(getSpreadSheets(4, 5)).toEqual({
      left: { mode: "text", pageIndex: 4 },
      right: { mode: "blank" },
    });
    expect(getSpreadSheets(2, 3)).toEqual({
      left: { mode: "blank" },
      right: { mode: "text", pageIndex: 2 },
    });
  });
});

describe("Viewer turn specs", () => {
  it("turns the current right sheet into the next spread's left sheet going forward", () => {
    expect(getViewerTurnSpec(0, 2, 6, false)).toEqual({
      kind: "forward",
      overlaySide: "right",
      commitPage: 2,
      underlayPage: 2,
      frontFace: {
        kind: "sheet",
        sheet: { mode: "image", pageIndex: 1 },
        side: "right",
      },
      backFace: {
        kind: "sheet",
        sheet: { mode: "image", pageIndex: 3 },
        side: "left",
      },
      underlaySheets: {
        left: { mode: "text", pageIndex: 0 },
        right: { mode: "text", pageIndex: 2 },
      },
    });
  });

  it("keeps the blank closing sheet beneath a forward turn onto an odd final page", () => {
    expect(getViewerTurnSpec(2, 4, 5, false)).toMatchObject({
      kind: "forward",
      frontFace: {
        kind: "sheet",
        sheet: { mode: "text", pageIndex: 2 },
        side: "right",
      },
      backFace: {
        kind: "sheet",
        sheet: { mode: "text", pageIndex: 4 },
        side: "left",
      },
      underlaySheets: {
        left: { mode: "image", pageIndex: 3 },
        right: { mode: "blank" },
      },
    });
  });

  it("turns the current left sheet into the previous spread's right sheet going backward", () => {
    expect(getViewerTurnSpec(2, 0, 6, false)).toEqual({
      kind: "backward",
      overlaySide: "left",
      commitPage: 0,
      underlayPage: 0,
      frontFace: {
        kind: "sheet",
        sheet: { mode: "image", pageIndex: 3 },
        side: "left",
      },
      backFace: {
        kind: "sheet",
        sheet: { mode: "image", pageIndex: 1 },
        side: "right",
      },
      underlaySheets: {
        left: { mode: "text", pageIndex: 0 },
        right: { mode: "text", pageIndex: 2 },
      },
    });
  });

  it("defines mobile turns as single-page overlays", () => {
    expect(getViewerTurnSpec(2, 3, 6, true)).toEqual({
      kind: "forward",
      overlaySide: "full",
      commitPage: 3,
      underlayPage: 3,
      frontFace: { kind: "page", pageIndex: 2, layout: "single" },
      backFace: { kind: "page", pageIndex: 3, layout: "single" },
    });
  });

  it("defines cover opening and closing transitions explicitly", () => {
    expect(getViewerTurnSpec(-1, 0, 6, false)).toEqual({
      kind: "cover-open",
      overlaySide: "full",
      commitPage: 0,
      underlayPage: 0,
      frontFace: { kind: "cover" },
      backFace: { kind: "inside-cover" },
    });

    expect(getViewerTurnSpec(0, -1, 6, false)).toEqual({
      kind: "cover-close",
      overlaySide: "full",
      commitPage: -1,
      underlayPage: 0,
      frontFace: { kind: "inside-cover" },
      backFace: { kind: "cover" },
    });
  });
});
