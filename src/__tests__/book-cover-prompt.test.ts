// 専用表紙（Book.coverStorageKey）用プロンプトの形状テスト。
// Page.pageIndex 0（本文1ページ目）の使い回しではなく、表紙固有の制約
// （上部1/3の余白 / 2:3 縦構図 / 文字を描かない）が必ず入ることを守る。

import { describe, expect, it } from "vitest";

import { ILLUSTRATION_STYLES } from "@/lib/constants";
import { buildBookCoverImagePrompt } from "@/lib/geminiImage";
import { buildBookCoverPrompt } from "@/lib/prompts";

const TITLE = "海の見える丘";
const CHARACTER_SHEET =
  "MAIN: a man in his 40s, short black hair, mustard-yellow cardigan. PALETTE: mustard yellow, cream white";

describe("buildBookCoverPrompt (ja)", () => {
  const prompt = buildBookCoverPrompt(TITLE, CHARACTER_SHEET, "watercolor");

  it("defaults to the ja variant", () => {
    expect(prompt).toBe(
      buildBookCoverPrompt(TITLE, CHARACTER_SHEET, "watercolor", "ja")
    );
  });

  it("carries the final title and the character sheet", () => {
    expect(prompt).toContain(JSON.stringify(TITLE));
    expect(prompt).toContain(CHARACTER_SHEET);
  });

  it("states the cover-specific composition constraints", () => {
    expect(prompt).toContain("表紙");
    expect(prompt).toContain("2:3");
    expect(prompt).toContain("上部1/3");
    expect(prompt).toContain("DO NOT render any text");
  });

  it("keeps the same no-visible-face policy as the preview prompt", () => {
    expect(prompt).toContain("no visible facial features");
  });

  it("appends the style promptModifier verbatim at the end", () => {
    expect(prompt.endsWith(ILLUSTRATION_STYLES.watercolor.promptModifier)).toBe(true);
  });

  it("caps the generated prompt at 100 English words", () => {
    expect(prompt).toContain("100語以内");
  });

  it("falls back to a safe note when no character sheet is available", () => {
    const withoutSheet = buildBookCoverPrompt(TITLE, undefined, "watercolor");
    expect(withoutSheet).toContain("未取得");
    expect(withoutSheet).not.toContain(CHARACTER_SHEET);
  });
});

describe("buildBookCoverPrompt (en)", () => {
  const prompt = buildBookCoverPrompt(TITLE, CHARACTER_SHEET, "storybook", "en");

  it("is written in English and differs from the ja variant", () => {
    expect(prompt).toContain("front cover");
    expect(prompt).not.toBe(
      buildBookCoverPrompt(TITLE, CHARACTER_SHEET, "storybook", "ja")
    );
  });

  it("states the same cover-specific composition constraints", () => {
    expect(prompt).toContain("Portrait 2:3 composition");
    expect(prompt).toContain("UPPER THIRD");
    expect(prompt).toContain("DO NOT render any text");
    expect(prompt).toContain("no visible facial features");
    expect(prompt).toContain("within 100 words");
  });

  it("appends the style promptModifier verbatim at the end", () => {
    expect(prompt.endsWith(ILLUSTRATION_STYLES.storybook.promptModifier)).toBe(true);
  });

  it("falls back to a safe note when no character sheet is available", () => {
    const withoutSheet = buildBookCoverPrompt(TITLE, undefined, "storybook", "en");
    expect(withoutSheet).toContain("not available");
    expect(withoutSheet).not.toContain(CHARACTER_SHEET);
  });
});

describe("buildBookCoverImagePrompt", () => {
  it("keeps the page-path block order: style → characters → scene → rules", () => {
    const finalPrompt = buildBookCoverImagePrompt({
      coverPrompt: "A quiet harbour at dawn.",
      styleModifier: "soft watercolor",
      characterSheet: CHARACTER_SHEET,
    });

    const styleIndex = finalPrompt.indexOf("[Art style");
    const characterIndex = finalPrompt.indexOf("[Recurring characters");
    const sceneIndex = finalPrompt.indexOf("[Scene — front cover");
    const coverRulesIndex = finalPrompt.indexOf("[Cover composition rules]");
    const consistencyIndex = finalPrompt.indexOf("[Consistency rules]");

    expect(styleIndex).toBe(0);
    expect(characterIndex).toBeGreaterThan(styleIndex);
    expect(sceneIndex).toBeGreaterThan(characterIndex);
    expect(coverRulesIndex).toBeGreaterThan(sceneIndex);
    expect(consistencyIndex).toBeGreaterThan(coverRulesIndex);
  });

  it("omits empty blocks and still carries the cover rules", () => {
    const finalPrompt = buildBookCoverImagePrompt({
      coverPrompt: "A quiet harbour at dawn.",
      styleModifier: "",
    });

    expect(finalPrompt).not.toContain("[Art style");
    expect(finalPrompt).not.toContain("[Recurring characters");
    expect(finalPrompt).toContain("A quiet harbour at dawn.");
    expect(finalPrompt).toContain("portrait 2:3 frame");
    expect(finalPrompt).toContain("Do not render any text");
  });
});
