import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import React from "react";

const mocks = vi.hoisted(() => ({
  getLocale: vi.fn(),
}));

vi.mock("next-intl/server", () => ({
  getLocale: mocks.getLocale,
}));

describe("home page", () => {
  beforeEach(() => {
    mocks.getLocale.mockResolvedValue("ja");
  });

  afterEach(() => {
    vi.clearAllMocks();
    vi.resetModules();
  });

  it("renders the variant C 'Storybook Shelf' landing page from the design handoff", async () => {
    const { default: HomePage } = await import("@/app/page");
    const markup = renderToStaticMarkup(await HomePage());

    // brand + hero
    expect(markup).toContain("omoide");
    expect(markup).toContain("あの頃は、そして今は");
    expect(markup).toContain("みんなの人生を、");
    expect(markup).toContain("一冊の絵本にする。");
    expect(markup).toContain("本棚をつくる（無料）");

    // CTAs wired to real app routes
    expect(markup).toContain('href="/shelf/new"');

    // core sections present
    expect(markup).toContain("つくりかた");
    expect(markup).toContain("AIインタビュー");
    expect(markup).toContain("みんなの絵本"); // shared shelf scene
    expect(markup).toContain("料金プラン");
    // Placeholder testimonials/stats must not ship (景品表示法 risk)
    expect(markup).not.toContain("お客様の声");
    expect(markup).not.toContain("1,284");
    expect(markup).not.toContain("4.8★");
    expect(markup).toContain("よくある質問");

    // full-bleed root marker hides the global app chrome
    expect(markup).toContain("omoide-root");

    // JA footer keeps the Japanese legal/support routes (no /en/ prefix)
    expect(markup).toContain('href="/legal/privacy"');
    expect(markup).toContain('href="/support"');
    expect(markup).not.toContain('href="/en/legal"');
  });

  it("renders English LP copy when request locale resolves to English", async () => {
    mocks.getLocale.mockResolvedValue("en");

    const { default: HomePage } = await import("@/app/page");
    const markup = renderToStaticMarkup(await HomePage());

    expect(markup).toContain("Start your shelf");
    expect(markup).toContain("Taking Over the Farm");
    expect(markup).not.toContain("本棚をつくる（無料）");
  });
});
