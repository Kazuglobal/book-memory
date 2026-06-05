import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

describe("i18n", () => {
  it("defines Japanese and English locales", async () => {
    const { SUPPORTED_LOCALES, isSupportedLocale, marketingCopy } = await import(
      "@/lib/i18n"
    );

    expect(SUPPORTED_LOCALES).toEqual(["ja", "en"]);
    expect(isSupportedLocale("ja")).toBe(true);
    expect(isSupportedLocale("en")).toBe(true);
    expect(marketingCopy.en.headline).toContain("picture books");
  });

  it("renders the English landing page", async () => {
    const { default: EnglishHomePage } = await import("@/app/en/page");
    const markup = renderToStaticMarkup(EnglishHomePage());

    expect(markup).toContain("omoide");
    expect(markup).toContain("ehon");
    expect(markup).toContain("Create a shelf");
    expect(markup).toContain("/en/legal/privacy");
  });
});

