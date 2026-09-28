// Spines (2026-09-29): set titles vertically like a real Japanese spine —
// characters stay upright and stack top to bottom; marks whose shape depends on
// the writing direction (ー, brackets, …) and Latin words turn sideways.
import { describe, expect, it } from "vitest";
import { fitVertical, verticalTokens } from "@/lib/shelf3d/verticalText";
import type { TextMeasurer } from "@/lib/shelf3d/textLayout";

/** Full-width glyphs are 1em wide, ASCII half an em. */
function measurerForSize(size: number): TextMeasurer {
  return {
    measureWidth: (text: string) =>
      Array.from(text).reduce((sum, char) => sum + (char.charCodeAt(0) < 0x80 ? 0.5 : 1) * size, 0),
  };
}

describe("verticalTokens", () => {
  it("keeps kana and kanji upright, one per cell", () => {
    expect(verticalTokens("海の記憶")).toEqual([
      { text: "海", kind: "upright" },
      { text: "の", kind: "upright" },
      { text: "記", kind: "upright" },
      { text: "憶", kind: "upright" },
    ]);
  });

  it("turns the long vowel mark and brackets sideways", () => {
    const kinds = verticalTokens("「ラーメン」").map((token) => `${token.text}:${token.kind}`);
    expect(kinds).toEqual([
      "「:rotated",
      "ラ:upright",
      "ー:rotated",
      "メ:upright",
      "ン:upright",
      "」:rotated",
    ]);
  });

  it("sets a one- or two-digit number across one cell (tate-chu-yoko)", () => {
    expect(verticalTokens("3年B組")).toEqual([
      { text: "3", kind: "tateChuYoko" },
      { text: "年", kind: "upright" },
      { text: "B", kind: "upright" },
      { text: "組", kind: "upright" },
    ]);
    expect(verticalTokens("いま、やりたい100のこと").find((token) => token.text === "100")?.kind).toBe(
      "rotated"
    );
  });

  it("lays a Latin word on its side as one unit", () => {
    expect(verticalTokens("Tokyo の夜")[0]).toEqual({ text: "Tokyo", kind: "rotated" });
  });
});

describe("fitVertical", () => {
  const sizes = [40, 32, 24];

  it("uses the largest size that fits", () => {
    const layout = fitVertical("海の記憶", { sizes, maxHeight: 200, tracking: 0, measurerForSize });
    expect(layout.size).toBe(40);
    expect(layout.height).toBe(160);
    expect(layout.truncated).toBe(false);
  });

  it("steps down the ladder before giving up", () => {
    const layout = fitVertical("海の記憶の話", { sizes, maxHeight: 200, tracking: 0, measurerForSize });
    expect(layout.size).toBe(32);
    expect(layout.truncated).toBe(false);
  });

  it("shifts small punctuation to the top-right of its cell", () => {
    const layout = fitVertical("いま、", { sizes, maxHeight: 400, tracking: 0, measurerForSize });
    const comma = layout.cells[2];
    expect(comma.dx).toBeGreaterThan(0);
    expect(comma.dy).toBeLessThan(0);
  });

  it("ends a title that cannot fit with a sideways ellipsis", () => {
    const layout = fitVertical("とてもながいえほんのタイトル", {
      sizes,
      maxHeight: 150,
      tracking: 0.1,
      measurerForSize,
    });
    expect(layout.truncated).toBe(true);
    expect(layout.cells.at(-1)).toMatchObject({ text: "…", rotate: true });
    expect(layout.height).toBeLessThanOrEqual(150);
  });
});
