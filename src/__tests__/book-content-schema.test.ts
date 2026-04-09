import { describe, it, expect } from "vitest";
import { BookContentSchema } from "@/lib/schemas";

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

  it("should reject more than 10 pages", () => {
    const pages = Array.from({ length: 11 }, (_, i) => ({
      text: `page ${i}`,
      narration: `narration ${i}`,
      imagePrompt: `prompt ${i}`,
    }));
    const invalid = { title: "テスト", pages };
    const result = BookContentSchema.safeParse(invalid);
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
});
