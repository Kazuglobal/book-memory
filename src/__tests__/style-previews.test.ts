import { describe, it, expect } from "vitest";
import { ILLUSTRATION_STYLES } from "@/lib/constants";
import type { IllustrationStyle } from "@/lib/constants";

/**
 * Tests for style preview system.
 * Verifies that all 12 styles have corresponding preview components
 * and that the StylePreviews module exports them correctly.
 */
describe("StylePreviews module", () => {
  it("should export a preview component for every illustration style", async () => {
    const module = await import("@/components/StylePreviews");
    const styleKeys = Object.keys(ILLUSTRATION_STYLES) as IllustrationStyle[];

    for (const key of styleKeys) {
      const componentName = `${key.charAt(0).toUpperCase()}${key
        .slice(1)
        .replace(/_([a-z])/g, (_, c) => c.toUpperCase())}Preview`;
      expect(module).toHaveProperty(componentName);
      expect(typeof (module as Record<string, unknown>)[componentName]).toBe("function");
    }
  });

  it("should export exactly 12 preview components", async () => {
    const module = await import("@/components/StylePreviews");
    const previewExports = Object.keys(module).filter((k) =>
      k.endsWith("Preview")
    );
    expect(previewExports).toHaveLength(12);
  });
});

describe("Icons module should NOT contain style previews", () => {
  it("should not export WatercolorPreview", async () => {
    const module = await import("@/components/Icons");
    expect(module).not.toHaveProperty("WatercolorPreview");
  });

  it("should not export StorybookPreview", async () => {
    const module = await import("@/components/Icons");
    expect(module).not.toHaveProperty("StorybookPreview");
  });

  it("should not export ShowaRetroPreview", async () => {
    const module = await import("@/components/Icons");
    expect(module).not.toHaveProperty("ShowaRetroPreview");
  });
});
