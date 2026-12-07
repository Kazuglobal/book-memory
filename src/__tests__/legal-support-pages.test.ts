// Characterization tests for the legal / privacy / support pages, written
// BEFORE the ja/en page unification and kept unchanged across it: the rendered
// markup of every pre-existing route is pinned byte-for-byte via snapshots and
// the metadata objects are pinned by exact equality, so the refactor to shared
// locale-keyed content modules provably changes nothing user-visible.
//
// The appConfig accessors are mocked with fixed values (the real ones read
// env), making the markup deterministic. The pages use no next-intl API — the
// unprefixed routes render Japanese by design (see the note in
// src/app/legal/page.tsx), the /en routes mount the same content with
// locale="en".

import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { ReactElement } from "react";

const fixtures = vi.hoisted(() => ({
  legal: {
    sellerName: "テスト販売合同会社",
    operatorName: "テスト 太郎",
    address: "東京都テスト区1-2-3",
    contactEmail: "legal@example.test",
    addressNote: "住所は請求があれば遅滞なく開示します",
    phoneNote: "電話番号は請求があれば遅滞なく開示します",
  },
  support: {
    contactEmail: "legal@example.test",
    responseTargetHours: 48,
  },
}));

vi.mock("@/lib/appConfig", () => ({
  getLegalDisclosure: () => fixtures.legal,
  getSupportConfig: () => fixtures.support,
}));

interface PageModule {
  default: () => ReactElement | Promise<ReactElement>;
  metadata?: unknown;
}

async function renderRoute(mod: PageModule): Promise<string> {
  return renderToStaticMarkup(await mod.default());
}

describe("japanese routes (unprefixed)", () => {
  it("/legal renders the tokusho disclosure from configured values", async () => {
    const markup = await renderRoute(await import("@/app/legal/page"));

    expect(markup).toContain("特定商取引法に基づく表記");
    expect(markup).toContain(fixtures.legal.sellerName);
    expect(markup).toContain(fixtures.legal.operatorName);
    expect(markup).toContain(fixtures.legal.address);
    expect(markup).toContain(fixtures.legal.contactEmail);
    expect(markup).toContain("無料お試し（2ページ）: 0円");
    expect(markup).toContain("ライトプラン（6ページ）: 680円（税込）");
    expect(markup).toContain("スタンダードプラン（10ページ）: 980円（税込）");
    expect(markup).toContain("プレミアムプラン（16ページ）: 1,480円（税込）");
    expect(markup).toContain("カスタムプラン（17〜30ページ）: 200円 ＋ 80円×ページ数（税込）");
    expect(markup).toContain("クレジットカード（Stripe経由）");
    expect(markup).toMatchSnapshot();
  });

  it("/legal/tokusho renders exactly the same markup as /legal", async () => {
    const tokusho = await renderRoute(await import("@/app/legal/tokusho/page"));
    const legal = await renderRoute(await import("@/app/legal/page"));

    expect(tokusho).toBe(legal);
  });

  it("/legal/privacy renders the privacy policy with the contact email", async () => {
    const markup = await renderRoute(await import("@/app/legal/privacy/page"));

    expect(markup).toContain("プライバシーポリシー");
    expect(markup).toContain("1. 取得する情報");
    expect(markup).toContain("アップロードした写真データ");
    expect(markup).toContain("公開・非公開の設定を問わず");
    expect(markup).toContain("「AIの絵にもどす」");
    expect(markup).toContain("定期処理で自動的に再試行します");
    expect(markup).not.toContain("表紙プレビュー");
    expect(markup).toContain("Turnstile");
    expect(markup).toContain("IPアドレス");
    expect(markup).toContain("プラン選択画面で無料ミニ絵本の欄が表示されると");
    expect(markup).toContain("6. お問合せ");
    expect(markup).toContain(`href="mailto:${fixtures.legal.contactEmail}"`);
    expect(markup).toContain('href="/"');
    expect(markup).toMatchSnapshot();
  });

  it("/support renders the support contact and response target", async () => {
    const markup = await renderRoute(await import("@/app/support/page"));

    expect(markup).toContain("サポート");
    expect(markup).toContain("48 時間以内");
    expect(markup).toContain(`href="mailto:${fixtures.support.contactEmail}"`);
    expect(markup).toContain("返金について");
    expect(markup).toContain("データ削除について");
    expect(markup).toMatchSnapshot();
  });

  it("keeps the japanese metadata verbatim", async () => {
    const legal = await import("@/app/legal/page");
    const tokusho = await import("@/app/legal/tokusho/page");
    const privacy = await import("@/app/legal/privacy/page");
    const support = await import("@/app/support/page");

    expect(legal.metadata).toEqual({
      title: "特定商取引法に基づく表記",
      description: "おもいだなの販売事業者情報と取引条件",
      alternates: {
        canonical: "/legal",
        languages: { ja: "/legal", en: "/en/legal", "x-default": "/legal" },
      },
      robots: { index: true, follow: true },
    });
    // /legal/tokusho is the same page (linked from checkout): canonical → /legal.
    expect(tokusho.metadata).toEqual(legal.metadata);
    expect(privacy.metadata).toEqual({
      title: "プライバシーポリシー",
      description: "個人情報の取扱いについて",
      alternates: {
        canonical: "/legal/privacy",
        languages: { ja: "/legal/privacy", en: "/en/legal/privacy", "x-default": "/legal/privacy" },
      },
      robots: { index: true, follow: true },
    });
    expect(support.metadata).toEqual({
      title: "サポート",
      description: "おもいだなのサポート窓口と返金・削除に関する連絡先",
      alternates: {
        canonical: "/support",
        languages: { ja: "/support", en: "/en/support", "x-default": "/support" },
      },
      robots: { index: true, follow: true },
    });
  });
});

describe("english routes (/en)", () => {
  it("/en/legal renders the english disclosure from configured values", async () => {
    const markup = await renderRoute(await import("@/app/en/legal/page"));

    expect(markup).toContain("Legal Disclosure");
    expect(markup).toContain("Transaction Terms");
    expect(markup).toContain(fixtures.legal.sellerName);
    expect(markup).toContain(fixtures.legal.contactEmail);
    expect(markup).toContain("Free mini-book, 2 pages: JPY 0");
    expect(markup).toContain("Light plan, 6 pages: JPY 680, tax included");
    expect(markup).toContain("Standard plan, 10 pages: JPY 980, tax included");
    expect(markup).toContain("Premium plan, 16 pages: JPY 1,480, tax included");
    expect(markup).toContain(
      "Custom plan, 17 to 30 pages: JPY 200 plus JPY 80 per page, tax included"
    );
    expect(markup).toContain("Credit card payments are processed by Stripe.");
    expect(markup).toMatchSnapshot();
  });

  it("/en/legal/privacy renders the english privacy policy", async () => {
    const markup = await renderRoute(await import("@/app/en/legal/privacy/page"));

    expect(markup).toContain("Privacy Policy");
    expect(markup).toContain("photos you choose to upload");
    expect(markup).toContain("AI processing");
    expect(markup).toContain("regardless of whether the book is currently shared publicly");
    expect(markup).toContain("revert to the AI illustration");
    expect(markup).toContain("automatically retried in the background until deletion succeeds");
    expect(markup).toContain("Deletion requests");
    expect(markup.toLowerCase()).not.toContain("cover preview");
    expect(markup).toContain("Turnstile");
    expect(markup).toContain("IP address");
    expect(markup).toContain("as soon as the free mini-book section appears");
    expect(markup).toContain(`href="mailto:${fixtures.legal.contactEmail}"`);
    expect(markup).toMatchSnapshot();
  });

  it("/en/support renders the english support page", async () => {
    const markup = await renderRoute(await import("@/app/en/support/page"));

    expect(markup).toContain("Support");
    expect(markup).toContain("within 48 hours");
    expect(markup).toContain(`href="mailto:${fixtures.support.contactEmail}"`);
    expect(markup).toContain("Refunds");
    expect(markup).toContain("Data Deletion");
    expect(markup).toMatchSnapshot();
  });

  it("/en/legal/tokusho renders exactly the same markup as /en/legal", async () => {
    // The English mirror of /legal/tokusho: the checkout screen's Legal
    // Disclosure link resolves here via localizedPathname in the en locale.
    const tokusho = await renderRoute(await import("@/app/en/legal/tokusho/page"));
    const legal = await renderRoute(await import("@/app/en/legal/page"));

    expect(tokusho).toBe(legal);
  });

  it("declares /en/legal/tokusho canonical + hreflang metadata", async () => {
    const tokusho = await import("@/app/en/legal/tokusho/page");

    // Same page as /en/legal: canonical → /en/legal.
    expect(tokusho.metadata).toEqual({
      title: "Legal Disclosure",
      alternates: {
        canonical: "/en/legal",
        languages: { ja: "/legal", en: "/en/legal", "x-default": "/legal" },
      },
      robots: { index: true, follow: true },
    });
  });

  it("keeps the english metadata verbatim", async () => {
    const legal = await import("@/app/en/legal/page");
    const privacy = await import("@/app/en/legal/privacy/page");
    const support = await import("@/app/en/support/page");

    expect(legal.metadata).toEqual({
      title: "Legal Disclosure",
      alternates: {
        canonical: "/en/legal",
        languages: { ja: "/legal", en: "/en/legal", "x-default": "/legal" },
      },
      robots: { index: true, follow: true },
    });
    expect(privacy.metadata).toEqual({
      title: "Privacy Policy",
      alternates: {
        canonical: "/en/legal/privacy",
        languages: { ja: "/legal/privacy", en: "/en/legal/privacy", "x-default": "/legal/privacy" },
      },
      robots: { index: true, follow: true },
    });
    expect(support.metadata).toEqual({
      title: "Support",
      alternates: {
        canonical: "/en/support",
        languages: { ja: "/support", en: "/en/support", "x-default": "/support" },
      },
      robots: { index: true, follow: true },
    });
  });
});
