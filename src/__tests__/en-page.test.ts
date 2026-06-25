import { afterEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import React from "react";

describe("english home page", () => {
  afterEach(() => {
    vi.clearAllMocks();
    vi.resetModules();
  });

  it("renders the variant C 'Storybook Shelf' landing page in English", async () => {
    const { default: EnglishHomePage } = await import("@/app/en/page");
    const markup = renderToStaticMarkup(React.createElement(EnglishHomePage));

    // brand + hero (English copy)
    expect(markup).toContain("omoide");
    expect(markup).toContain("The years between, finally written down");
    expect(markup).toContain("beautifully illustrated.");
    expect(markup).toContain("Start your shelf");

    // CTAs wired to real app routes
    expect(markup).toContain('href="/shelf/new"');

    // core sections present (English labels)
    expect(markup).toContain("How it works");
    expect(markup).toContain("AI interview");
    expect(markup).toContain("Pricing");
    expect(markup).toContain("FAQ");

    // localized footer links point at the English legal/support routes
    expect(markup).toContain("Privacy");
    expect(markup).toContain("Support");
    expect(markup).toContain('href="/en/legal/privacy"');
    expect(markup).toContain('href="/en/legal"');
    expect(markup).toContain('href="/en/support"');

    // full-bleed root marker hides the global app chrome
    expect(markup).toContain("omoide-root");

    // must NOT fall back to the Japanese hero copy
    expect(markup).not.toContain("あの頃は、そして今は");
  });

  it("exposes canonical + hreflang metadata for the /en route", async () => {
    const mod = await import("@/app/en/page");
    expect(mod.metadata.alternates?.canonical).toBe("/en");
    expect(mod.metadata.alternates?.languages).toMatchObject({ ja: "/", en: "/en" });
  });
});
