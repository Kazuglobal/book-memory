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
    const catalogs = [
      { locale: "ja", messages: (await import("@/messages/ja")).default },
      { locale: "en", messages: (await import("@/messages/en")).default },
    ];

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

    // The service was renamed (2026-09-28); the old "omoide·ehon" wordmark must
    // not come back (UX-07). Class names still contain "omoide", so match the mark.
    expect(markup).toContain("Omoidana");
    expect(markup).not.toMatch(/omoide<span[^>]*>·<\/span>ehon/);
    expect(markup).toContain("Start your shelf");
    expect(markup).toContain("/en/legal/privacy");
  });
});

