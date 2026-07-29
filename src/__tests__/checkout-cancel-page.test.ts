// The checkout cancel page is a server component; the next-intl server API is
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
  const { default: CheckoutCancelPage } = await import(
    "@/app/checkout/cancel/page"
  );
  return renderToStaticMarkup(await CheckoutCancelPage());
}

describe("checkout cancel page", () => {
  afterEach(() => {
    resetServerTestLocale();
    vi.resetModules();
  });

  it("renders the Japanese copy with always-valid destinations", async () => {
    const markup = await renderPage();

    expect(markup).toContain("お支払いを中断しました");
    expect(markup).toContain(
      "インタビューの内容はそのまま残っています。準備ができたら、いつでもお支払いに進めます。"
    );
    expect(markup).toContain("マイライブラリを開く");
    expect(markup).toContain("トップに戻る");
    expect(markup).toContain('href="/library"');
    expect(markup).toContain('href="/"');
  });

  it("renders the English copy in the en locale", async () => {
    setServerTestLocale("en");
    const markup = await renderPage();

    expect(markup).toContain("Your payment was interrupted");
    expect(markup).toContain("Open My library");
    expect(markup).toContain("Back to home");
  });
});
