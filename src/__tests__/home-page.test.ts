import { afterEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import React from "react";

describe("home page", () => {
  afterEach(() => {
    vi.clearAllMocks();
    vi.resetModules();
  });

  it("presents the reunion organizer landing page messaging", async () => {
    const { default: HomePage } = await import("@/app/page");
    const markup = renderToStaticMarkup(React.createElement(HomePage));

    expect(markup).toContain("同窓会が、");
    expect(markup).toContain("近況報告だけで終わらなくなる。");
    expect(markup).toContain("無料で本棚を作る");
    expect(markup).toContain("会う前から、みんなの人生を読める");
    expect(markup).toContain("参加URLを受け取った方はこちら");
    expect(markup).toContain("幹事がやることは3つだけ");
    expect(markup).toContain("再会が深くなる3つの理由");
    expect(markup).toContain("すでに本棚を作った幹事へ");
    expect(markup).toContain("今年の同窓会を、忘れられない再会に。");
    expect(
      markup.includes("data-testid=\"page-turn-book-hero\"") ||
        markup.includes("lp-hero__cover-image")
    ).toBe(true);
    expect(markup).toContain("data-testid=\"page-turn-book-middle\"");
    expect(markup).toContain("data-testid=\"page-turn-book-cta\"");
  });
});
