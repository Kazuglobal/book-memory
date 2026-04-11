import { describe, it, expect } from "vitest";
import {
  isValidIllustrationStyle,
  isValidPricingPlan,
  isValidId,
  isValidUuid,
} from "@/lib/validation";

describe("isValidIllustrationStyle", () => {
  it("should accept all 12 valid styles", () => {
    const validStyles = [
      "watercolor", "storybook", "showa_retro",
      "ukiyoe", "manga", "oil_painting",
      "pencil_sketch", "pixel_art", "anime_fantasy",
      "ink_wash", "crayon", "pop_art",
    ];
    for (const style of validStyles) {
      expect(isValidIllustrationStyle(style)).toBe(true);
    }
  });

  it("should reject invalid styles", () => {
    expect(isValidIllustrationStyle("ghibli")).toBe(false);
    expect(isValidIllustrationStyle("")).toBe(false);
    expect(isValidIllustrationStyle("invalid")).toBe(false);
    expect(isValidIllustrationStyle("WATERCOLOR")).toBe(false);
  });
});

describe("isValidPricingPlan", () => {
  it("should accept valid plans", () => {
    expect(isValidPricingPlan("light")).toBe(true);
    expect(isValidPricingPlan("standard")).toBe(true);
    expect(isValidPricingPlan("premium")).toBe(true);
  });

  it("should reject invalid plans", () => {
    expect(isValidPricingPlan("free")).toBe(false);
    expect(isValidPricingPlan("")).toBe(false);
    expect(isValidPricingPlan("LIGHT")).toBe(false);
  });
});

describe("isValidId", () => {
  it("should accept valid cuid", () => {
    expect(isValidId("clx1234567890abcdefghij")).toBe(true);
  });

  it("should reject invalid ids", () => {
    expect(isValidId("")).toBe(false);
    expect(isValidId("123")).toBe(false);
    expect(isValidId("not-a-cuid")).toBe(false);
  });
});

describe("isValidUuid", () => {
  it("should accept valid uuid", () => {
    expect(isValidUuid("550e8400-e29b-41d4-a716-446655440000")).toBe(true);
  });

  it("should reject invalid uuid", () => {
    expect(isValidUuid("")).toBe(false);
    expect(isValidUuid("not-a-uuid")).toBe(false);
    expect(isValidUuid("clx1234567890abcdefghij")).toBe(false);
  });
});
