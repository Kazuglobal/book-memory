// @vitest-environment happy-dom
// shelfPack namespace: ShelfPackPanel (organizer bulk payment) and
// PackRedeemCard (participant seat redemption) render the shipped ja catalog
// verbatim, and the en catalog under the en locale.
import React from "react";
import { describe, expect, it, vi } from "vitest";
import { renderMarkupWithIntl } from "@/test-utils/intl";
import ShelfPackPanel from "@/components/ShelfPackPanel";
import PackRedeemCard from "@/components/PackRedeemCard";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

const PAID_PACK = {
  id: "pack_1",
  plan: "standard",
  seatsTotal: 10,
  seatsUsed: 2,
  status: "paid",
};

describe("ShelfPackPanel", () => {
  it("renders the Japanese purchase form and paid pack summary", () => {
    const markup = renderMarkupWithIntl(
      <ShelfPackPanel shelfId="shelf_1" packs={[PAID_PACK]} />
    );

    expect(markup).toContain("幹事まとめ払い（人数パック）");
    expect(markup).toContain(
      "人数分をまとめて前払いすると、参加者は決済なしで絵本を作れます。会費に含める運用がおすすめです。"
    );
    expect(markup).toContain(
      '<span class="font-bold">スタンダードプラン</span>'
    );
    expect(markup).toContain("残り8枠（2/10人が使用済み）");
    expect(markup).toContain("プラン");
    expect(markup).toContain("人数");
    expect(markup).toContain("領収メール送付先");
    expect(markup).toContain('placeholder="kanji@example.com"');
    expect(markup).toContain("スタンダード（6ページ ¥2,480）");
    expect(markup).toContain("10人分をまとめて支払う（¥24,800）");
  });

  it("hides the pack list when no pack is paid yet", () => {
    const markup = renderMarkupWithIntl(
      <ShelfPackPanel
        shelfId="shelf_1"
        packs={[{ ...PAID_PACK, status: "pending" }]}
      />
    );

    expect(markup).not.toContain("使用済み");
    expect(markup).toContain("幹事まとめ払い（人数パック）");
  });

  it("renders the English copy under the en locale", () => {
    const markup = renderMarkupWithIntl(
      <ShelfPackPanel shelfId="shelf_1" packs={[PAID_PACK]} />,
      { locale: "en" }
    );

    expect(markup).toContain("Shelf pack (organizer pays for everyone)");
    expect(markup).toContain(
      '<span class="font-bold">Standard plan</span>'
    );
    expect(markup).toContain("8 seats left (2 of 10 used)");
    expect(markup).toContain("Standard (6 pages, ¥2,480)");
    expect(markup).toContain("Pay for 10 people at once (¥24,800)");
    expect(markup).toContain('placeholder="organizer@example.com"');
  });
});

describe("PackRedeemCard", () => {
  it("renders the Japanese redeem copy with plan details", () => {
    const markup = renderMarkupWithIntl(
      <PackRedeemCard
        interviewId="clxinterviewabcdefghij"
        illustrationStyle="watercolor"
        plan="standard"
        seatsLeft={8}
      />
    );

    expect(markup).toContain("幹事支払い済み");
    expect(markup).toContain("この本棚は、まとめ払いで作れます");
    expect(markup).toContain(
      "幹事がスタンダードプラン（6ページ）を人数分支払い済みです。 あなたの支払いは不要で、残り8枠です。"
    );
    expect(markup).toContain("無料で絵本をつくる（まとめ払いを使う）");
  });

  it("renders the English redeem copy under the en locale", () => {
    const markup = renderMarkupWithIntl(
      <PackRedeemCard
        interviewId="clxinterviewabcdefghij"
        illustrationStyle="watercolor"
        plan="premium"
        seatsLeft={1}
      />,
      { locale: "en" }
    );

    expect(markup).toContain("Paid by your organizer");
    expect(markup).toContain("This shelf is covered by a shelf pack");
    expect(markup).toContain(
      "Your organizer has already paid for the Premium plan (12 pages) for the group."
    );
    expect(markup).toContain("1 seat left.");
    expect(markup).toContain(
      "Create your book for free (use the shelf pack)"
    );
  });
});
