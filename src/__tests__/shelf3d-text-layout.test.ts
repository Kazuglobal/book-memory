import { describe, expect, it } from "vitest";
import {
  createCanvasMeasurer,
  fitFontSize,
  segmentText,
  wrapText,
  type TextMeasurer,
} from "@/lib/shelf3d/textLayout";

/** Every code point is exactly `perChar` wide — deterministic and easy to reason about. */
function fixedMeasurer(perChar: number): TextMeasurer {
  return {
    measureWidth: (text: string) => Array.from(text).length * perChar,
  };
}

const NO_LINE_START_CHARS = Array.from("、。，．・：；？！ーっゃゅょ）」』】");
const NO_LINE_END_CHARS = Array.from("（「『【〔([{");

describe("segmentText", () => {
  it("keeps a Latin word (plus its trailing spaces) as one atom", () => {
    expect(segmentText("Hello wonderful world")).toEqual([
      "Hello ",
      "wonderful ",
      "world",
    ]);
  });

  it("splits Japanese into one segment per character", () => {
    expect(segmentText("おもいで")).toEqual(["お", "も", "い", "で"]);
  });

  it("handles mixed Japanese and Latin runs", () => {
    expect(segmentText("私はAI絵本を作る")).toEqual([
      "私",
      "は",
      "AI",
      "絵",
      "本",
      "を",
      "作",
      "る",
    ]);
  });
});

describe("wrapText — Japanese", () => {
  it("wraps a long Japanese sentence at the measured width", () => {
    const measurer = fixedMeasurer(10);
    // 5 characters per line at maxWidth 50.
    const lines = wrapText("あいうえおかきくけこさしすせそ", 50, measurer);

    expect(lines).toEqual(["あいうえお", "かきくけこ", "さしすせそ"]);
  });

  it("re-wraps at a narrower width", () => {
    const measurer = fixedMeasurer(10);
    const lines = wrapText("あいうえおかきくけこさしすせそ", 30, measurer);

    expect(lines).toEqual(["あいう", "えおか", "きくけ", "こさし", "すせそ"]);
  });

  it("wraps a realistic Japanese sentence instead of returning one long line", () => {
    const measurer = fixedMeasurer(12);
    const text =
      "こどものころ、なつやすみになるといつも祖母の家へあそびに行きました。";
    const lines = wrapText(text, 120, measurer);

    expect(lines.length).toBeGreaterThan(1);
    for (const line of lines) {
      expect(Array.from(line).length).toBeLessThanOrEqual(11);
    }
    expect(lines.join("")).toBe(text);
  });
});

describe("wrapText — English", () => {
  it("never breaks inside a word", () => {
    const measurer = fixedMeasurer(10);
    const lines = wrapText("Hello wonderful world", 100, measurer);

    expect(lines).toEqual(["Hello", "wonderful", "world"]);
  });

  it("packs as many whole words per line as fit", () => {
    const measurer = fixedMeasurer(10);
    const lines = wrapText("a bb ccc dddd", 100, measurer);

    // "a bb ccc" measures 8 chars (80) trimmed; adding " dddd" would exceed 100.
    expect(lines).toEqual(["a bb ccc", "dddd"]);
  });

  it("keeps a single over-long word on its own line rather than looping", () => {
    const measurer = fixedMeasurer(10);
    const lines = wrapText("supercalifragilistic ok", 50, measurer);

    expect(lines).toEqual(["supercalifragilistic", "ok"]);
  });
});

describe("wrapText — 禁則処理 (kinsoku)", () => {
  it("never starts a line with 行頭禁則 characters", () => {
    const measurer = fixedMeasurer(10);
    const lines = wrapText("あいうえお。かきくけこ、さしすせそ", 50, measurer);

    for (const line of lines) {
      expect(NO_LINE_START_CHARS).not.toContain(Array.from(line)[0]);
    }
    expect(lines.join("")).toBe("あいうえお。かきくけこ、さしすせそ");
  });

  it("pulls the preceding character down with a stranded 。", () => {
    const measurer = fixedMeasurer(10);
    const lines = wrapText("あいうえお。かきくけこ", 50, measurer);

    expect(lines[0]).toBe("あいうえ");
    expect(lines[1]?.startsWith("お。")).toBe(true);
  });

  it("never ends a line with 行末禁則 characters", () => {
    const measurer = fixedMeasurer(10);
    const lines = wrapText("あいうえ「おかきくけこ」さし", 50, measurer);

    for (const line of lines) {
      const last = Array.from(line)[Array.from(line).length - 1];
      expect(NO_LINE_END_CHARS).not.toContain(last);
    }
    expect(lines.join("")).toBe("あいうえ「おかきくけこ」さし");
  });

  it("moves an opening 「 to the next line", () => {
    const measurer = fixedMeasurer(10);
    const lines = wrapText("あいうえ「おかきくけこ", 50, measurer);

    expect(lines[0]).toBe("あいうえ");
    expect(lines[1]?.startsWith("「お")).toBe(true);
  });

  it("does not loop forever when kinsoku cannot be satisfied", () => {
    const measurer = fixedMeasurer(10);
    const lines = wrapText("。。。。。。", 10, measurer);

    expect(lines).toEqual(["。", "。", "。", "。", "。", "。"]);
  });
});

describe("wrapText — hard breaks", () => {
  it("honours explicit newlines", () => {
    const measurer = fixedMeasurer(10);
    const lines = wrapText("あい\nうえ", 1000, measurer);

    expect(lines).toEqual(["あい", "うえ"]);
  });

  it("keeps blank lines between paragraphs", () => {
    const measurer = fixedMeasurer(10);
    expect(wrapText("あ\n\nい", 1000, measurer)).toEqual(["あ", "", "い"]);
  });

  it("normalises CRLF", () => {
    const measurer = fixedMeasurer(10);
    expect(wrapText("abc\r\ndef", 1000, measurer)).toEqual(["abc", "def"]);
  });

  it("returns no lines for empty text", () => {
    expect(wrapText("", 100, fixedMeasurer(10))).toEqual([]);
  });
});

describe("wrapText — maxLines and ellipsis", () => {
  it("truncates with an ellipsis instead of silently dropping text", () => {
    const measurer = fixedMeasurer(10);
    const lines = wrapText("あいうえおかきくけこさしすせそ", 50, measurer, {
      maxLines: 2,
    });

    expect(lines).toHaveLength(2);
    expect(lines[0]).toBe("あいうえお");
    expect(lines[1]).toBe("かきくけ…");
    expect(measurer.measureWidth(lines[1])).toBeLessThanOrEqual(50);
  });

  it("supports a custom ellipsis string", () => {
    const measurer = fixedMeasurer(10);
    const lines = wrapText("あいうえおかきくけこ", 50, measurer, {
      maxLines: 1,
      ellipsis: "...",
    });

    expect(lines).toEqual(["あい..."]);
  });

  it("does not add an ellipsis when everything fits", () => {
    const measurer = fixedMeasurer(10);
    const lines = wrapText("あいうえお", 50, measurer, { maxLines: 3 });

    expect(lines).toEqual(["あいうえお"]);
  });

  it("truncates a single-line title for a spine", () => {
    const measurer = fixedMeasurer(10);
    const [line] = wrapText(
      "とてもとてもながいえほんのタイトルです",
      80,
      measurer,
      { maxLines: 1 }
    );

    expect(line.endsWith("…")).toBe(true);
    expect(measurer.measureWidth(line)).toBeLessThanOrEqual(80);
  });
});

describe("wrapText — pathological widths", () => {
  it("terminates when maxWidth is narrower than one glyph", () => {
    const measurer = fixedMeasurer(10);
    const lines = wrapText("こんにちは", 1, measurer);

    expect(lines).toEqual(["こ", "ん", "に", "ち", "は"]);
  });

  it("terminates when maxWidth is zero or negative", () => {
    const measurer = fixedMeasurer(10);
    expect(wrapText("abc def", 0, measurer)).toEqual(["abc", "def"]);
    expect(wrapText("abc def", -10, measurer)).toEqual(["abc", "def"]);
  });

  it("terminates when maxWidth is NaN", () => {
    const measurer = fixedMeasurer(10);
    expect(wrapText("あい", Number.NaN, measurer)).toEqual(["あ", "い"]);
  });
});

describe("createCanvasMeasurer", () => {
  it("delegates to measureText", () => {
    const measurer = createCanvasMeasurer({
      measureText: (text: string) => ({ width: text.length * 3 }),
    });

    expect(measurer.measureWidth("abcd")).toBe(12);
  });
});

describe("fitFontSize", () => {
  const measurerForSize = (size: number): TextMeasurer => fixedMeasurer(size);

  it("returns the largest size that fits the box", () => {
    const fitted = fitFontSize("あいうえおかきくけこ", {
      maxWidth: 100,
      maxHeight: 100,
      lineHeightRatio: 1.5,
      sizes: [40, 20, 10],
      measurerForSize,
    });

    // 40px: 2 chars/line -> 5 lines * 60 = 300 > 100. 20px: 5 chars/line ->
    // 2 lines * 30 = 60 <= 100.
    expect(fitted.size).toBe(20);
    expect(fitted.lines).toEqual(["あいうえお", "かきくけこ"]);
  });

  it("walks the ladder from largest to smallest regardless of input order", () => {
    const fitted = fitFontSize("あい", {
      maxWidth: 100,
      maxHeight: 100,
      lineHeightRatio: 1.5,
      sizes: [10, 40, 20],
      measurerForSize,
    });

    expect(fitted.size).toBe(40);
  });

  it("respects the maxLines cap", () => {
    const fitted = fitFontSize("あいうえおかきくけこ", {
      maxWidth: 100,
      maxHeight: 1000,
      lineHeightRatio: 1.5,
      sizes: [40, 20, 10],
      maxLines: 1,
      measurerForSize,
    });

    expect(fitted.size).toBe(10);
    expect(fitted.lines).toHaveLength(1);
  });

  it("falls back to the smallest size with ellipsised lines when nothing fits", () => {
    const fitted = fitFontSize("あいうえおかきくけこさしすせそたちつてと", {
      maxWidth: 20,
      maxHeight: 30,
      lineHeightRatio: 1.5,
      sizes: [40, 20, 10],
      measurerForSize,
    });

    expect(fitted.size).toBe(10);
    // 30 / (10 * 1.5) = 2 lines allowed.
    expect(fitted.lines).toHaveLength(2);
    expect(fitted.lines[1].endsWith("…")).toBe(true);
  });

  it("always allows at least one line", () => {
    const fitted = fitFontSize("あいうえお", {
      maxWidth: 20,
      maxHeight: 1,
      lineHeightRatio: 1.5,
      sizes: [10],
      measurerForSize,
    });

    expect(fitted.lines).toHaveLength(1);
    expect(fitted.lines[0].endsWith("…")).toBe(true);
  });

  it("does not throw on an empty size ladder", () => {
    const fitted = fitFontSize("あい", {
      maxWidth: 100,
      maxHeight: 100,
      lineHeightRatio: 1.5,
      sizes: [],
      measurerForSize,
    });

    expect(fitted.size).toBe(12);
  });
});
