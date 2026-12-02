import { describe, it, expect } from "vitest";
import { BookContentSchema } from "@/lib/schemas";
import { CUSTOM_PLAN_CONFIG, FREE_BOOK_PAGES } from "@/lib/constants";
import {
  MAX_IMAGE_PROMPT_LENGTH,
  MAX_PAGE_TEXT_LENGTH,
  MAX_TITLE_LENGTH,
} from "@/lib/validation";

describe("BookContentSchema (Zod validation)", () => {
  it("should accept valid book content", () => {
    const valid = {
      title: "友との再会",
      pages: [
        { text: "ある日", imagePrompt: "a sunny day" },
        { text: "友と会った", imagePrompt: "two friends meeting" },
        { text: "楽しかった", imagePrompt: "happy moments" },
      ],
    };
    const result = BookContentSchema.safeParse(valid);
    expect(result.success).toBe(true);
  });

  it("should reject empty title", () => {
    const invalid = {
      title: "",
      pages: [
        { text: "a", imagePrompt: "a" },
        { text: "b", imagePrompt: "b" },
        { text: "c", imagePrompt: "c" },
      ],
    };
    const result = BookContentSchema.safeParse(invalid);
    expect(result.success).toBe(false);
  });

  it("should accept FREE_BOOK_PAGES (2) pages", () => {
    const valid = {
      title: "テスト",
      pages: Array.from({ length: FREE_BOOK_PAGES }, (_, i) => ({
        text: `page ${i}`,
        imagePrompt: `prompt ${i}`,
      })),
    };
    const result = BookContentSchema.safeParse(valid);
    expect(result.success).toBe(true);
  });

  it("should reject fewer than FREE_BOOK_PAGES pages", () => {
    const invalid = {
      title: "テスト",
      pages: [{ text: "a", imagePrompt: "a" }],
    };
    const result = BookContentSchema.safeParse(invalid);
    expect(result.success).toBe(false);
  });

  it("should accept up to CUSTOM_PLAN_CONFIG.maxPages pages", () => {
    const pages = Array.from({ length: CUSTOM_PLAN_CONFIG.maxPages }, (_, i) => ({
      text: `page ${i}`,
      imagePrompt: `prompt ${i}`,
    }));
    const result = BookContentSchema.safeParse({ title: "テスト", pages });
    expect(result.success).toBe(true);
  });

  it("should reject more than CUSTOM_PLAN_CONFIG.maxPages pages", () => {
    const pages = Array.from({ length: CUSTOM_PLAN_CONFIG.maxPages + 1 }, (_, i) => ({
      text: `page ${i}`,
      imagePrompt: `prompt ${i}`,
    }));
    const result = BookContentSchema.safeParse({ title: "テスト", pages });
    expect(result.success).toBe(false);
  });

  it("should reject page with empty text", () => {
    const invalid = {
      title: "テスト",
      pages: [
        { text: "", imagePrompt: "a" },
        { text: "b", imagePrompt: "b" },
        { text: "c", imagePrompt: "c" },
      ],
    };
    const result = BookContentSchema.safeParse(invalid);
    expect(result.success).toBe(false);
  });

  it("should reject page with missing imagePrompt", () => {
    const invalid = {
      title: "テスト",
      pages: [
        { text: "a" },
        { text: "b", imagePrompt: "b" },
        { text: "c", imagePrompt: "c" },
      ],
    };
    const result = BookContentSchema.safeParse(invalid);
    expect(result.success).toBe(false);
  });

  it("should reject completely invalid structure", () => {
    const result = BookContentSchema.safeParse({ foo: "bar" });
    expect(result.success).toBe(false);
  });

  it("should reject null/undefined", () => {
    expect(BookContentSchema.safeParse(null).success).toBe(false);
    expect(BookContentSchema.safeParse(undefined).success).toBe(false);
  });

  it("should reject title exceeding max length", () => {
    const invalid = {
      title: "あ".repeat(MAX_TITLE_LENGTH + 1),
      pages: [
        { text: "a", imagePrompt: "a" },
        { text: "b", imagePrompt: "b" },
        { text: "c", imagePrompt: "c" },
      ],
    };
    const result = BookContentSchema.safeParse(invalid);
    expect(result.success).toBe(false);
  });

  it("should accept title at exact max length", () => {
    const valid = {
      title: "あ".repeat(MAX_TITLE_LENGTH),
      pages: [
        { text: "a", imagePrompt: "a" },
        { text: "b", imagePrompt: "b" },
        { text: "c", imagePrompt: "c" },
      ],
    };
    const result = BookContentSchema.safeParse(valid);
    expect(result.success).toBe(true);
  });

  it("should trim and reject whitespace-only title", () => {
    const invalid = {
      title: "   ",
      pages: [
        { text: "a", imagePrompt: "a" },
        { text: "b", imagePrompt: "b" },
        { text: "c", imagePrompt: "c" },
      ],
    };
    const result = BookContentSchema.safeParse(invalid);
    expect(result.success).toBe(false);
  });

  it("should reject page text exceeding max length", () => {
    const invalid = {
      title: "テスト",
      pages: [
        { text: "あ".repeat(MAX_PAGE_TEXT_LENGTH + 1), imagePrompt: "a" },
        { text: "b", imagePrompt: "b" },
        { text: "c", imagePrompt: "c" },
      ],
    };
    const result = BookContentSchema.safeParse(invalid);
    expect(result.success).toBe(false);
  });

  it("should accept page text at exact max length", () => {
    const valid = {
      title: "テスト",
      pages: [
        { text: "あ".repeat(MAX_PAGE_TEXT_LENGTH), imagePrompt: "a" },
        { text: "b", imagePrompt: "b" },
        { text: "c", imagePrompt: "c" },
      ],
    };
    const result = BookContentSchema.safeParse(valid);
    expect(result.success).toBe(true);
  });

  it("should trim and reject whitespace-only page text", () => {
    const invalid = {
      title: "テスト",
      pages: [
        { text: "   ", imagePrompt: "a" },
        { text: "b", imagePrompt: "b" },
        { text: "c", imagePrompt: "c" },
      ],
    };
    const result = BookContentSchema.safeParse(invalid);
    expect(result.success).toBe(false);
  });

  it("should reject imagePrompt exceeding max length", () => {
    const invalid = {
      title: "テスト",
      pages: [
        { text: "a", imagePrompt: "x".repeat(MAX_IMAGE_PROMPT_LENGTH + 1) },
        { text: "b", imagePrompt: "b" },
        { text: "c", imagePrompt: "c" },
      ],
    };
    const result = BookContentSchema.safeParse(invalid);
    expect(result.success).toBe(false);
  });

  it("should accept imagePrompt at exact max length", () => {
    const valid = {
      title: "テスト",
      pages: [
        { text: "a", imagePrompt: "x".repeat(MAX_IMAGE_PROMPT_LENGTH) },
        { text: "b", imagePrompt: "b" },
        { text: "c", imagePrompt: "c" },
      ],
    };
    const result = BookContentSchema.safeParse(valid);
    expect(result.success).toBe(true);
  });

  describe("characterSheet (画像一貫性用の任意フィールド)", () => {
    const basePages = [
      { text: "a", imagePrompt: "a" },
      { text: "b", imagePrompt: "b" },
      { text: "c", imagePrompt: "c" },
    ];

    it("should accept a valid character sheet", () => {
      const result = BookContentSchema.safeParse({
        title: "テスト",
        characterSheet: "MAIN: short black hair. PALETTE: mustard yellow",
        pages: basePages,
      });
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.characterSheet).toBe(
          "MAIN: short black hair. PALETTE: mustard yellow"
        );
      }
    });

    it("should accept content without characterSheet", () => {
      const result = BookContentSchema.safeParse({
        title: "テスト",
        pages: basePages,
      });
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.characterSheet).toBeUndefined();
      }
    });

    // 回帰テスト(レビューC-1): モデルが不正な characterSheet を返しても、
    // このフィールドだけ undefined に落ち、本文生成全体は失敗しない
    it.each([
      ["null", null],
      ["empty string", ""],
      ["whitespace only", "   "],
      ["non-string (number)", 42],
      ["non-string (object)", { name: "MAIN" }],
      ["exceeding max length", "x".repeat(MAX_IMAGE_PROMPT_LENGTH + 1)],
    ])(
      "should degrade %s characterSheet to undefined without failing the whole parse",
      (_label, characterSheet) => {
        const result = BookContentSchema.safeParse({
          title: "テスト",
          characterSheet,
          pages: basePages,
        });
        expect(result.success).toBe(true);
        if (result.success) {
          expect(result.data.characterSheet).toBeUndefined();
        }
      }
    );
  });
});
