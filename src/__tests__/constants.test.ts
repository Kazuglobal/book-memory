import { describe, it, expect } from "vitest";
import {
  ILLUSTRATION_STYLES,
  PRICING_PLANS,
  INTERVIEW_MIN_TURNS,
  INTERVIEW_MAX_TURNS,
} from "@/lib/constants";
import type { IllustrationStyle } from "@/lib/constants";

describe("ILLUSTRATION_STYLES", () => {
  const expectedKeys: string[] = [
    "watercolor",
    "storybook",
    "showa_retro",
    "ukiyoe",
    "manga",
    "oil_painting",
    "pencil_sketch",
    "pixel_art",
    "anime_fantasy",
    "ink_wash",
    "crayon",
    "pop_art",
  ];

  it("should have exactly 12 styles", () => {
    expect(Object.keys(ILLUSTRATION_STYLES)).toHaveLength(12);
  });

  it("should contain all expected style keys", () => {
    for (const key of expectedKeys) {
      expect(ILLUSTRATION_STYLES).toHaveProperty(key);
    }
  });

  it("each style should have label, description, and promptModifier", () => {
    for (const key of Object.keys(ILLUSTRATION_STYLES)) {
      const style = ILLUSTRATION_STYLES[key as IllustrationStyle];
      expect(style.label).toBeTruthy();
      expect(style.description).toBeTruthy();
      expect(style.promptModifier).toBeTruthy();
    }
  });

  it("promptModifier should be in English", () => {
    for (const key of Object.keys(ILLUSTRATION_STYLES)) {
      const style = ILLUSTRATION_STYLES[key as IllustrationStyle];
      // promptModifier should not contain Japanese characters
      expect(style.promptModifier).not.toMatch(/[\u3040-\u309F\u30A0-\u30FF\u4E00-\u9FAF]/);
    }
  });

  it("should NOT contain 'ghibli' in any key or promptModifier", () => {
    for (const key of Object.keys(ILLUSTRATION_STYLES)) {
      expect(key.toLowerCase()).not.toContain("ghibli");
      const style = ILLUSTRATION_STYLES[key as IllustrationStyle];
      expect(style.promptModifier.toLowerCase()).not.toContain("ghibli");
    }
  });
});

describe("PRICING_PLANS", () => {
  it("should have 3 plans: light, standard, premium", () => {
    expect(Object.keys(PRICING_PLANS)).toEqual(["light", "standard", "premium"]);
  });

  it("light plan should be 4 pages at 300 yen", () => {
    expect(PRICING_PLANS.light.pages).toBe(4);
    expect(PRICING_PLANS.light.priceYen).toBe(300);
  });

  it("standard plan should be 6 pages at 500 yen", () => {
    expect(PRICING_PLANS.standard.pages).toBe(6);
    expect(PRICING_PLANS.standard.priceYen).toBe(500);
  });

  it("premium plan should be 10 pages at 980 yen", () => {
    expect(PRICING_PLANS.premium.pages).toBe(10);
    expect(PRICING_PLANS.premium.priceYen).toBe(980);
  });

  it("each plan should have a label", () => {
    for (const plan of Object.values(PRICING_PLANS)) {
      expect(plan.label).toBeTruthy();
    }
  });
});

describe("Interview turn limits", () => {
  it("INTERVIEW_MIN_TURNS should be 3", () => {
    expect(INTERVIEW_MIN_TURNS).toBe(3);
  });

  it("INTERVIEW_MAX_TURNS should be 10", () => {
    expect(INTERVIEW_MAX_TURNS).toBe(10);
  });

  it("MIN should be less than MAX", () => {
    expect(INTERVIEW_MIN_TURNS).toBeLessThan(INTERVIEW_MAX_TURNS);
  });
});
