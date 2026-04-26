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

    expect(markup).toContain("同窓会の再会を、もっと深く。");
    expect(markup).toContain("会う前から、");
    expect(markup).toContain("みんなの人生を読む。");
    expect(markup).toContain("無料で本棚を作る");
    expect(markup).toContain("招待URLを受け取った方はこちら");
    expect(markup).toContain("すでにある絵本を見る");
    expect(markup).toContain("マイライブラリ");
    expect(markup).toContain("本棚作成は無料");
    expect(markup).toContain("幹事の手間は最小限");
    expect(markup).toContain("幹事がやることは、たった3つ。");
    expect(markup).toContain("同窓会の再会が、もっと深くなる3つの理由");
    expect(markup).toContain("絵本のスタイル");
    expect(markup).toContain("利用イメージ");
    expect(markup).toContain("水彩画");
    expect(markup).toContain("絵本風");
    expect(markup).toContain("昭和レトロ");
    expect(markup).toContain("本棚の作成は無料。絵本は1冊ごとにお選びいただけます。");
    expect(markup).toContain("本棚作成は無料");
    expect(markup).toContain("ライト");
    expect(markup).toContain("スタンダード");
    expect(markup).toContain("プレミアム");
    expect(markup).toContain("今年の同窓会を、忘れられない再会に。");
    expect(markup).toContain("data-testid=\"hero-visual-scene\"");
    expect(markup).toContain("lp-hero-scene__shelf");
    expect(markup).toContain("lp-hero-scene__open-book");
    expect(markup).toContain("lp-hero-scene__badge");
    expect(markup).not.toContain("lp-hero__cover-image");
    expect(markup).toContain("data-testid=\"page-turn-book-cta\"");
    expect(markup).toContain("data-plan=\"free\"");
    expect(markup).toContain("data-plan=\"standard\"");
  });
});
