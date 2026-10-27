// The global 404 boundary is a server component; the next-intl server API is
// mocked with the real shipped catalogs (see test-utils/intlServer) so these
// tests assert the translations we actually ship.
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  resetServerTestLocale,
  setServerTestLocale,
} from "@/test-utils/intlServer";

vi.mock("next-intl/server", async () =>
  (await import("@/test-utils/intlServer")).nextIntlServerMock()
);

async function renderPage(): Promise<string> {
  const { default: NotFound } = await import("@/app/not-found");
  return renderToStaticMarkup(await NotFound());
}

describe("global not-found page", () => {
  afterEach(() => {
    resetServerTestLocale();
    vi.resetModules();
  });

  it("renders the Japanese copy and leads with the recovery route", async () => {
    const markup = await renderPage();

    expect(markup).toContain("ページが見つかりませんでした");
    expect(markup).toContain(
      "お探しのページは移動または削除された可能性があります。"
    );
    expect(markup).toContain("購入時のメールアドレスから復元できます。");
    expect(markup).toContain("マイライブラリを開く");
    expect(markup).toContain("購入した絵本を復元する");
    expect(markup).toContain("トップに戻る");
    expect(markup).toContain('href="/recover"');
    expect(markup).toContain('href="/library"');
    // UX-14: unpaid answers cannot be restored by email; say so instead of
    // sending the reader to a recovery that will not find anything.
    expect(markup).toContain("お支払い前の回答は、回答したブラウザでのみ続けられます。");
  });

  it("renders the English copy in the en locale", async () => {
    setServerTestLocale("en");
    const markup = await renderPage();

    expect(markup).toContain("Page not found");
    expect(markup).toContain("Restore a purchased book");
    expect(markup).toContain("Open My library");
    // UX-14: "Back to home" leads English readers to the English home.
    expect(markup).toMatch(/<a[^>]*href="\/en"[^>]*>Back to home<\/a>/);
  });
});
