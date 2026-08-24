import { describe, expect, it } from "vitest";
import { pageIndexFor, spreadCount } from "@/lib/shelf3d/spreads";

/**
 * 見開きの割り当て。「最後のページが必ずどこかの見開きに現れる」ことと
 * 「空白だけの見開きが末尾に増えない」ことを両方確かめる。
 */
function pagesOnSpread(spread: number, pageCount: number) {
  const left = pageIndexFor(spread, "left");
  const right = pageIndexFor(spread, "right");
  return {
    left: left >= 0 && left < pageCount ? left : null,
    right: right < pageCount ? right : null,
  };
}

describe("3D reader spreads", () => {
  const PAGE_COUNTS = [4, 5, 6, 7, 8, 12, 13, 15, 30];

  it("shows every page exactly once across the spreads", () => {
    for (const pageCount of PAGE_COUNTS) {
      const seen: number[] = [];
      for (let spread = 0; spread <= spreadCount(pageCount); spread += 1) {
        const { left, right } = pagesOnSpread(spread, pageCount);
        if (left !== null) seen.push(left);
        if (right !== null) seen.push(right);
      }
      expect(seen.sort((a, b) => a - b), `pageCount=${pageCount}`).toEqual(
        Array.from({ length: pageCount }, (_, index) => index)
      );
    }
  });

  it("never ends on a spread with nothing on it", () => {
    for (const pageCount of PAGE_COUNTS) {
      const last = pagesOnSpread(spreadCount(pageCount), pageCount);
      expect(
        last.left !== null || last.right !== null,
        `pageCount=${pageCount} ends on a blank spread`
      ).toBe(true);
    }
  });

  it("opens on the first story page with the inside cover on the left", () => {
    const first = pagesOnSpread(0, 12);
    expect(first.left).toBeNull();
    expect(first.right).toBe(0);
  });

  it("degrades safely for a book with no pages", () => {
    expect(spreadCount(0)).toBe(0);
    expect(pagesOnSpread(0, 0)).toEqual({ left: null, right: null });
  });
});
