// Cover titles (2026-09-29): break Japanese titles between words (文節) — never
// mid-word like "プログラ／マーの夜" — prefer fewer lines while the type stays
// comfortably large, and balance the lines when a break is needed.
import { describe, expect, it } from "vitest";
import { fitTitle, titleUnits, type TextMeasurer } from "@/lib/shelf3d/textLayout";

/** Every code point is exactly `size` wide at font size `size`. */
function measurerForSize(size: number): TextMeasurer {
  return { measureWidth: (text: string) => Array.from(text).length * size };
}

// A 400px-wide title box on a cover, same size ladder shape as coverCanvas.
const WIDTH = 400;
const SIZES = [80, 66, 56, 48, 41, 35, 30, 26];
const COMFORT = 46;

function layout(title: string) {
  return fitTitle(title, {
    maxWidth: WIDTH,
    maxHeight: 400,
    lineHeightRatio: 1.34,
    sizes: SIZES,
    maxLines: 4,
    comfortSize: COMFORT,
    measurerForSize,
  });
}

describe("titleUnits", () => {
  it.each([
    ["プログラマーの夜", ["プログラマーの", "夜"]],
    ["タクシー運転手の夜", ["タクシー", "運転手の", "夜"]],
    ["看護師になった私", ["看護師になった", "私"]],
    ["三代目のラーメン屋", ["三代目の", "ラーメン屋"]],
    ["イラストレーターの仕事部屋", ["イラストレーターの", "仕事部屋"]],
    ["いま、やりたい100のこと", ["いま、やりたい", "100のこと"]],
  ])("keeps words and their particles together: %s", (title, units) => {
    expect(titleUnits(title)).toEqual(units);
  });

  it("keeps Latin words whole with their trailing spaces", () => {
    expect(titleUnits("A Programmer's Night")).toEqual(["A ", "Programmer's ", "Night"]);
  });
});

describe("fitTitle", () => {
  it("keeps a title on one line when it fits at a comfortable size", () => {
    // 8 chars → 1 line at 48px (≥ comfort) instead of 2 lines at 80px.
    expect(layout("プログラマーの夜")).toEqual({ size: 48, lines: ["プログラマーの夜"] });
    expect(layout("保育士の毎日").lines).toEqual(["保育士の毎日"]);
  });

  it("breaks between words and balances the lines when one line is too small", () => {
    const result = layout("タクシー運転手の夜の物語");
    expect(result.lines).toEqual(["タクシー運転手の", "夜の物語"]);
    expect(result.size).toBeGreaterThanOrEqual(COMFORT);
  });

  it("never splits a word across lines", () => {
    for (const title of ["イラストレーターの仕事部屋", "図書館司書になってからのこと", "三代目のラーメン屋を継ぐ日"]) {
      const units = titleUnits(title);
      const lines = layout(title).lines;
      expect(lines.join("")).toBe(title);
      // Every line boundary is a unit boundary.
      let offset = 0;
      const boundaries = new Set(units.map((unit) => (offset += Array.from(unit).length)));
      let position = 0;
      for (const line of lines.slice(0, -1)) {
        position += Array.from(line).length;
        expect(boundaries.has(position)).toBe(true);
      }
    }
  });

  it("does not leave a single character alone on the last line when a better break exists", () => {
    expect(layout("三代目のラーメン屋の長い一日").lines.at(-1)!.length).toBeGreaterThan(1);
  });

  it("falls back to the plain fit (with an ellipsis) for text that cannot fit whole", () => {
    const long = "とてもながいえほんのタイトル".repeat(12);
    const result = layout(long);
    expect(result.lines.length).toBeLessThanOrEqual(4);
    expect(result.lines.at(-1)!.endsWith("…")).toBe(true);
  });
});
