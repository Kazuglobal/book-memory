import { describe, it, expect } from "vitest";
import { BookContentSchema } from "@/lib/schemas";
import {
  MAX_PAGE_TEXT_LENGTH,
  MAX_PAGE_NARRATION_LENGTH,
  MAX_TITLE_LENGTH,
} from "@/lib/validation";

describe("BookContentSchema (Zod validation)", () => {
  it("should accept valid book content", () => {
    const valid = {
      title: "友との再会",
      pages: [
        { text: "ある日", narration: "ある日のことでした", imagePrompt: "a sunny day" },
        { text: "友と会った", narration: "友と再会しました", imagePrompt: "two friends meeting" },
        { text: "楽しかった", narration: "楽しい時間でした", imagePrompt: "happy moments" },
      ],
    };
    const result = BookContentSchema.safeParse(valid);
    expect(result.success).toBe(true);
  });

  it("should reject empty title", () => {
    const invalid = {
      title: "",
      pages: [
        { text: "a", narration: "a", imagePrompt: "a" },
        { text: "b", narration: "b", imagePrompt: "b" },
        { text: "c", narration: "c", imagePrompt: "c" },
      ],
    };
    const result = BookContentSchema.safeParse(invalid);
    expect(result.success).toBe(false);
  });

  it("should reject fewer than 3 pages", () => {
    const invalid = {
      title: "テスト",
      pages: [
        { text: "a", narration: "a", imagePrompt: "a" },
        { text: "b", narration: "b", imagePrompt: "b" },
      ],
    };
    const result = BookContentSchema.safeParse(invalid);
    expect(result.success).toBe(false);
  });

  it("should accept up to 30 pages (CUSTOM_PLAN_CONFIG.maxPages)", () => {
    const pages = Array.from({ length: 30 }, (_, i) => ({
      text: `page ${i}`,
      narration: `narration ${i}`,
      imagePrompt: `prompt ${i}`,
    }));
    const result = BookContentSchema.safeParse({ title: "テスト", pages });
    expect(result.success).toBe(true);
  });

  it("should reject more than 30 pages", () => {
    const pages = Array.from({ length: 31 }, (_, i) => ({
      text: `page ${i}`,
      narration: `narration ${i}`,
      imagePrompt: `prompt ${i}`,
    }));
    const result = BookContentSchema.safeParse({ title: "テスト", pages });
    expect(result.success).toBe(false);
  });

  it("should reject page with empty text", () => {
    const invalid = {
      title: "テスト",
      pages: [
        { text: "", narration: "a", imagePrompt: "a" },
        { text: "b", narration: "b", imagePrompt: "b" },
        { text: "c", narration: "c", imagePrompt: "c" },
      ],
    };
    const result = BookContentSchema.safeParse(invalid);
    expect(result.success).toBe(false);
  });

  it("should reject page with missing imagePrompt", () => {
    const invalid = {
      title: "テスト",
      pages: [
        { text: "a", narration: "a" },
        { text: "b", narration: "b", imagePrompt: "b" },
        { text: "c", narration: "c", imagePrompt: "c" },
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
        { text: "a", narration: "a", imagePrompt: "a" },
        { text: "b", narration: "b", imagePrompt: "b" },
        { text: "c", narration: "c", imagePrompt: "c" },
      ],
    };
    const result = BookContentSchema.safeParse(invalid);
    expect(result.success).toBe(false);
  });

  it("should accept title at exact max length", () => {
    const valid = {
      title: "あ".repeat(MAX_TITLE_LENGTH),
      pages: [
        { text: "a", narration: "a", imagePrompt: "a" },
        { text: "b", narration: "b", imagePrompt: "b" },
        { text: "c", narration: "c", imagePrompt: "c" },
      ],
    };
    const result = BookContentSchema.safeParse(valid);
    expect(result.success).toBe(true);
  });

  it("should trim and reject whitespace-only title", () => {
    const invalid = {
      title: "   ",
      pages: [
        { text: "a", narration: "a", imagePrompt: "a" },
        { text: "b", narration: "b", imagePrompt: "b" },
        { text: "c", narration: "c", imagePrompt: "c" },
      ],
    };
    const result = BookContentSchema.safeParse(invalid);
    expect(result.success).toBe(false);
  });

  it("should reject page text exceeding max length", () => {
    const invalid = {
      title: "テスト",
      pages: [
        { text: "あ".repeat(MAX_PAGE_TEXT_LENGTH + 1), narration: "a", imagePrompt: "a" },
        { text: "b", narration: "b", imagePrompt: "b" },
        { text: "c", narration: "c", imagePrompt: "c" },
      ],
    };
    const result = BookContentSchema.safeParse(invalid);
    expect(result.success).toBe(false);
  });

  it("should accept page text at exact max length", () => {
    const valid = {
      title: "テスト",
      pages: [
        { text: "あ".repeat(MAX_PAGE_TEXT_LENGTH), narration: "a", imagePrompt: "a" },
        { text: "b", narration: "b", imagePrompt: "b" },
        { text: "c", narration: "c", imagePrompt: "c" },
      ],
    };
    const result = BookContentSchema.safeParse(valid);
    expect(result.success).toBe(true);
  });

  it("should reject page narration exceeding max length", () => {
    const invalid = {
      title: "テスト",
      pages: [
        { text: "a", narration: "あ".repeat(MAX_PAGE_NARRATION_LENGTH + 1), imagePrompt: "a" },
        { text: "b", narration: "b", imagePrompt: "b" },
        { text: "c", narration: "c", imagePrompt: "c" },
      ],
    };
    const result = BookContentSchema.safeParse(invalid);
    expect(result.success).toBe(false);
  });

  it("should trim and reject whitespace-only page text", () => {
    const invalid = {
      title: "テスト",
      pages: [
        { text: "   ", narration: "a", imagePrompt: "a" },
        { text: "b", narration: "b", imagePrompt: "b" },
        { text: "c", narration: "c", imagePrompt: "c" },
      ],
    };
    const result = BookContentSchema.safeParse(invalid);
    expect(result.success).toBe(false);
  });
});
