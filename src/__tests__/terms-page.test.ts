import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/appConfig", () => ({
  getLegalDisclosure: () => ({
    sellerName: "テスト販売合同会社",
    operatorName: "テスト 太郎",
    address: "東京都テスト区1-2-3",
    contactEmail: "legal@example.test",
  }),
}));

describe("terms of service pages", () => {
  it("/legal/terms names the seller and pins the decided terms", async () => {
    const page = await import("@/app/legal/terms/page");
    const markup = renderToStaticMarkup(page.default());

    expect(markup).toContain("利用規約");
    expect(markup).toContain("テスト販売合同会社（以下「当社」）");
    // Owner decisions (2026-09-25): 18+ only, in-service display only, Chiba court.
    expect(markup).toContain(
      "18歳未満の方は、保護者の同意の有無にかかわらず利用できません",
    );
    expect(markup).toContain(
      "広告・宣伝に利用者の同意なく利用することはありません",
    );
    // Review fixes: no ¥0 cap (full exemption), consumer's home court preserved.
    expect(markup).toContain("この上限は適用しません");
    expect(markup).toContain("自らの住所地を管轄する裁判所");
    expect(markup).toContain(
      "千葉地方裁判所を第一審の専属的合意管轄裁判所とします",
    );
    expect(markup).toContain('href="mailto:legal@example.test"');
    expect(page.metadata).toEqual({
      title: "利用規約 — おもいだな",
      description: "おもいだなの利用条件",
      alternates: {
        canonical: "/legal/terms",
        languages: { ja: "/legal/terms", en: "/en/legal/terms", "x-default": "/legal/terms" },
      },
      robots: { index: true, follow: true },
    });
  });

  it("/en/legal/terms renders the translation and defers to the Japanese text", async () => {
    const page = await import("@/app/en/legal/terms/page");
    const markup = renderToStaticMarkup(page.default());

    expect(markup).toContain("Terms of Service");
    expect(markup).toContain("even with a guardian&#x27;s consent");
    expect(markup).toContain("Chiba District Court");
    expect(markup).toContain('href="/legal/terms"');
    expect(page.metadata).toEqual({
      title: "Terms of Service - Omoidana",
      alternates: {
        canonical: "/en/legal/terms",
        languages: { ja: "/legal/terms", en: "/en/legal/terms", "x-default": "/legal/terms" },
      },
      robots: { index: true, follow: true },
    });
  });

  it("mirrors /legal/terms between locales", async () => {
    const { localizedPathname } = await import("@/lib/localeResolution");

    expect(localizedPathname("/legal/terms", "en")).toBe("/en/legal/terms");
    expect(localizedPathname("/en/legal/terms", "ja")).toBe("/legal/terms");
  });
});
