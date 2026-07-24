import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

describe("i18n", () => {
  it("defines Japanese and English locales", async () => {
    const { SUPPORTED_LOCALES, isSupportedLocale, DEFAULT_LOCALE } = await import(
      "@/lib/i18n"
    );

    expect(SUPPORTED_LOCALES).toEqual(["ja", "en"]);
    expect(isSupportedLocale("ja")).toBe(true);
    expect(isSupportedLocale("en")).toBe(true);
    expect(isSupportedLocale("fr")).toBe(false);
    expect(DEFAULT_LOCALE).toBe("ja");
  });

  it("ships a message catalog for every supported locale with matching keys", async () => {
    const { SUPPORTED_LOCALES } = await import("@/lib/i18n");
    const catalogs = await Promise.all(
      SUPPORTED_LOCALES.map(async (locale) => ({
        locale,
        messages: (await import(`@/messages/${locale}.json`)).default,
      }))
    );

    function flatten(value: unknown, prefix = ""): string[] {
      if (value === null || typeof value !== "object" || Array.isArray(value)) {
        return [prefix];
      }
      return Object.entries(value as Record<string, unknown>).flatMap(([key, child]) =>
        flatten(child, prefix ? `${prefix}.${key}` : key)
      );
    }

    const [reference, ...rest] = catalogs;
    const referenceKeys = flatten(reference.messages).sort();
    expect(referenceKeys).toContain("nav.brand");
    expect(referenceKeys).toContain("nav.footer.copyright");

    // A missing key would silently render the raw key path in production.
    for (const catalog of rest) {
      expect(flatten(catalog.messages).sort(), `locale: ${catalog.locale}`).toEqual(
        referenceKeys
      );
    }
  });

  it("renders the English landing page", async () => {
    const { default: EnglishHomePage } = await import("@/app/en/page");
    const markup = renderToStaticMarkup(EnglishHomePage());

    expect(markup).toContain("omoide");
    expect(markup).toContain("ehon");
    expect(markup).toContain("Start your shelf");
    expect(markup).toContain("/en/legal/privacy");
  });
});

