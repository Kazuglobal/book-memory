import { afterEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import React from "react";

describe("home page", () => {
  afterEach(() => {
    vi.clearAllMocks();
    vi.resetModules();
  });

  it("renders the variant C 'Storybook Shelf' landing page from the design handoff", async () => {
    const { default: HomePage } = await import("@/app/page");
    const markup = renderToStaticMarkup(React.createElement(HomePage));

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
    expect(markup).toContain("お客様の声");
    expect(markup).toContain("よくある質問");

    // full-bleed root marker hides the global app chrome
    expect(markup).toContain("omoide-root");

    // JA footer keeps the Japanese legal/support routes (no /en/ prefix)
    expect(markup).toContain('href="/legal/privacy"');
    expect(markup).toContain('href="/support"');
    expect(markup).not.toContain('href="/en/legal"');
  });
});
