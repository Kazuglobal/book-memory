import { describe, expect, it } from "vitest";
import {
  LOCALE_COOKIE_NAME,
  localeFromAcceptLanguage,
  localeFromCookieHeader,
  localeFromPathname,
  localizedPathname,
  resolveLocale,
} from "@/lib/localeResolution";

describe("localeFromPathname", () => {
  it("reads the /en prefix, and only as a whole segment", () => {
    expect(localeFromPathname("/en")).toBe("en");
    expect(localeFromPathname("/en/legal/privacy")).toBe("en");
    expect(localeFromPathname("/EN/support")).toBe("en");

    expect(localeFromPathname("/")).toBeNull();
    // Would be a false positive for a naive startsWith("/en") check.
    expect(localeFromPathname("/english-lessons")).toBeNull();
    expect(localeFromPathname("/shelf/new")).toBeNull();
  });

  it("does not treat /ja as a locale prefix (Japanese lives at the root)", () => {
    expect(localeFromPathname("/ja")).toBeNull();
  });
});

describe("localeFromCookieHeader", () => {
  it("extracts NEXT_LOCALE from a multi-cookie header", () => {
    expect(localeFromCookieHeader(`sid=abc; ${LOCALE_COOKIE_NAME}=en; theme=dark`)).toBe(
      "en"
    );
  });

  it("ignores unsupported, empty and lookalike cookie names", () => {
    expect(localeFromCookieHeader(`${LOCALE_COOKIE_NAME}=fr`)).toBeNull();
    expect(localeFromCookieHeader("MY_NEXT_LOCALE=en")).toBeNull();
    expect(localeFromCookieHeader("")).toBeNull();
    expect(localeFromCookieHeader(null)).toBeNull();
  });
});

describe("localeFromAcceptLanguage", () => {
  it("picks the highest-quality supported language", () => {
    expect(localeFromAcceptLanguage("ja,en-US;q=0.9,en;q=0.8")).toBe("ja");
    expect(localeFromAcceptLanguage("en-US;q=0.9,ja;q=0.4")).toBe("en");
  });

  it("skips unsupported languages instead of returning them", () => {
    expect(localeFromAcceptLanguage("fr-FR,fr;q=0.9,en;q=0.5")).toBe("en");
    expect(localeFromAcceptLanguage("fr-FR,de;q=0.9")).toBeNull();
  });

  it("treats q=0 as an explicit refusal", () => {
    expect(localeFromAcceptLanguage("en;q=0,ja;q=0.1")).toBe("ja");
    expect(localeFromAcceptLanguage("en;q=0")).toBeNull();
  });

  it("keeps header order when qualities tie", () => {
    expect(localeFromAcceptLanguage("en,ja")).toBe("en");
    expect(localeFromAcceptLanguage("ja,en")).toBe("ja");
  });

  it("returns null for missing or malformed headers", () => {
    expect(localeFromAcceptLanguage(null)).toBeNull();
    expect(localeFromAcceptLanguage("")).toBeNull();
  });
});

describe("resolveLocale", () => {
  it("lets the URL prefix win over a conflicting cookie", () => {
    // A visitor arriving on the English LP from search has no cookie yet, or has
    // a stale Japanese one; the URL is the explicit signal.
    expect(
      resolveLocale({
        pathname: "/en",
        cookieHeader: `${LOCALE_COOKIE_NAME}=ja`,
        acceptLanguage: "ja",
      })
    ).toBe("en");
  });

  it("falls back to the cookie once the URL carries no locale", () => {
    expect(
      resolveLocale({
        pathname: "/shelf/new",
        cookieHeader: `${LOCALE_COOKIE_NAME}=en`,
        acceptLanguage: "ja",
      })
    ).toBe("en");
  });

  it("falls back to Accept-Language when there is no cookie", () => {
    expect(
      resolveLocale({ pathname: "/library", acceptLanguage: "en-GB,en;q=0.9" })
    ).toBe("en");
  });

  it("defaults to Japanese when nothing matches", () => {
    expect(resolveLocale({ pathname: "/library", acceptLanguage: "fr" })).toBe("ja");
    expect(resolveLocale({})).toBe("ja");
  });
});

describe("localizedPathname", () => {
  it("prefixes only the routes that exist in both languages", () => {
    expect(localizedPathname("/", "en")).toBe("/en");
    expect(localizedPathname("/legal", "en")).toBe("/en/legal");
    expect(localizedPathname("/legal/privacy", "en")).toBe("/en/legal/privacy");
    expect(localizedPathname("/support", "en")).toBe("/en/support");
  });

  it("leaves funnel and JA-only routes unprefixed", () => {
    // The funnel has no /en routes — prefixing would 404.
    expect(localizedPathname("/shelf/new", "en")).toBe("/shelf/new");
    expect(localizedPathname("/library", "en")).toBe("/library");
    expect(localizedPathname("/legal/tokusho", "en")).toBe("/legal/tokusho");
  });

  it("strips the prefix when switching back to Japanese", () => {
    expect(localizedPathname("/en", "ja")).toBe("/");
    expect(localizedPathname("/en/legal/privacy", "ja")).toBe("/legal/privacy");
    expect(localizedPathname("/library", "ja")).toBe("/library");
  });

  it("is idempotent for a path already in the target locale", () => {
    expect(localizedPathname("/en/support", "en")).toBe("/en/support");
    expect(localizedPathname("/support", "ja")).toBe("/support");
  });
});
