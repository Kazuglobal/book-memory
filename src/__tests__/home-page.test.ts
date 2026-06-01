import { afterEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import React from "react";

describe("home page", () => {
  afterEach(() => {
    vi.clearAllMocks();
    vi.resetModules();
  });

  it("presents the organizer-focused landing page from the reference mock", async () => {
    const { default: HomePage } = await import("@/app/page");
    const markup = renderToStaticMarkup(React.createElement(HomePage));

    expect(markup).toContain("おもいでえほん");
    expect(markup).toContain("幹事の流れ");
    expect(markup).toContain("サンプル");
    expect(markup).toContain("招待URLを作る");
    expect(markup).toContain("同窓会の準備を、少し軽く。");
    expect(markup).toContain("招待URLを");
    expect(markup).toContain("送るだけで、");
    expect(markup).toContain("近況絵本が");
    expect(markup).toContain("本棚に集まる。");
    expect(markup).toContain("幹事は無料で本棚を作り、参加者へURLを");
    expect(markup).toContain("共有するだけ。参加者がスマホで質問に答えると、");
    expect(markup).toContain("無料で招待URLを作る");
    expect(markup).toContain("サンプルを見る");
    expect(markup).toContain("本棚作成は無料。絵本作成時だけ一冊300円〜 / 参加者はあとから編集可能");
    expect(markup).not.toContain("クレジットカード不要");
    expect(markup).toContain("1998年卒 桜丘高校 同窓会");
    expect(markup).toContain("コピー済み");
    expect(markup).toContain("回答状況");
    expect(markup).toContain("5分で招待まで完了");
    expect(markup).toContain("本棚名を入力");
    expect(markup).toContain("LINEやメールで共有");
    expect(markup).toContain("当日が話しやすくなる");
    expect(markup).toContain("昔話だけで終わらない");
    expect(markup).toContain("参加者の数だけ、今の一冊が並ぶ");
    expect(markup).toContain("私の転機に");
    expect(markup).toContain("幹事は");
    expect(markup).toContain("絵本は一冊300円から。");
    expect(markup).toContain("幹事 <span>（本棚の作成・管理）</span>");
    expect(markup).toContain("参加者 <span>（絵本の作成）</span>");
    expect(markup).toContain("安心して案内できる設定");
    expect(markup).toContain("公開範囲を管理");
    expect(markup).toContain("返金対応");
    expect(markup).toContain("次の同窓会を、");
    expect(markup).toContain("話したいことから始める。");
    expect(markup).toContain("href=\"/shelf/new\"");
    expect(markup).toContain("href=\"#sample\"");
    expect(markup).toContain("data-testid=\"hero-visual-scene\"");
    expect(markup).toContain("reunion-party-hero-crop.png");
    expect(markup).toContain("reunion-party-crop.png");
    expect(markup).toContain("generated%2Fline-share.png");
    expect(markup).toContain("generated%2Fcover-turning-point-v6.png");
    expect(markup).not.toContain("/lp/booklp-reference.png");
  });
});
