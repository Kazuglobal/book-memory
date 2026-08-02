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

    expect(localeFromPathname("/")).toBeNull();
    // Would be a false positive for a naive startsWith("/en") check.
    expect(localeFromPathname("/english-lessons")).toBeNull();
    expect(localeFromPathname("/shelf/new")).toBeNull();
  });

  it("is case-sensitive, matching Next.js routing", () => {
    // /EN is a 404, so treating it as English would persist a year-long cookie
    // for a page that never renders.
    expect(localeFromPathname("/EN/support")).toBeNull();
    expect(localeFromPathname("/En")).toBeNull();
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

  it("survives malformed percent-escapes instead of throwing", () => {
    // This runs in the middleware on every request. decodeURIComponent("%")
    // throws URIError, which would turn every page and API route into a 500
    // until the visitor manually cleared a cookie any same-origin script can
    // set. The value is matched raw for exactly this reason.
    for (const broken of ["%", "%E3%81", "ja%", "%%", "e%6e"]) {
      expect(() =>
        localeFromCookieHeader(`sid=1; ${LOCALE_COOKIE_NAME}=${broken}; theme=dark`)
      ).not.toThrow();
      expect(
        localeFromCookieHeader(`sid=1; ${LOCALE_COOKIE_NAME}=${broken}; theme=dark`)
      ).toBeNull();
    }
  });
});

describe("resolveLocale", () => {
  it("lets the URL prefix win over a conflicting cookie", () => {
    // A visitor arriving on the English LP from search has no cookie yet, or has
    // a stale Japanese one; the URL is the explicit signal.
    expect(
      resolveLocale({ pathname: "/en", cookieHeader: `${LOCALE_COOKIE_NAME}=ja` })
    ).toBe("en");
  });

  it("uses the highest-priority supported Accept-Language after URL and cookie", () => {
    expect(localeFromAcceptLanguage("fr-FR;q=0.9, en-US;q=0.8, ja;q=0.7")).toBe(
      "en"
    );
    expect(localeFromAcceptLanguage("en;q=0.4, ja-JP;q=0.9")).toBe("ja");
    expect(localeFromAcceptLanguage("fr, de;q=0.8")).toBeNull();

    expect(
      resolveLocale({
        pathname: "/share/example",
        cookieHeader: null,
        acceptLanguage: "en-US,en;q=0.9",
      })
    ).toBe("en");
  });

  it("keeps URL and cookie ahead of Accept-Language", () => {
    expect(
      resolveLocale({
        pathname: "/en",
        cookieHeader: `${LOCALE_COOKIE_NAME}=ja`,
        acceptLanguage: "ja",
      })
    ).toBe("en");
    expect(
      resolveLocale({
        pathname: "/share/example",
        cookieHeader: `${LOCALE_COOKIE_NAME}=ja`,
        acceptLanguage: "en",
      })
    ).toBe("ja");
  });

  it("falls back to the cookie once the URL carries no locale", () => {
    expect(
      resolveLocale({
        pathname: "/shelf/new",
        cookieHeader: `${LOCALE_COOKIE_NAME}=en`,
      })
    ).toBe("en");
  });

  it("defaults to Japanese when nothing matches", () => {
    expect(resolveLocale({ pathname: "/library" })).toBe("ja");
    expect(resolveLocale({})).toBe("ja");
  });
});

describe("localizedPathname", () => {
  it("prefixes only the routes that exist in both languages", () => {
    expect(localizedPathname("/", "en")).toBe("/en");
    expect(localizedPathname("/legal", "en")).toBe("/en/legal");
    expect(localizedPathname("/legal/privacy", "en")).toBe("/en/legal/privacy");
    // The checkout screen links here (PlanSelector), so the en locale must
    // land on the English legal disclosure.
    expect(localizedPathname("/legal/tokusho", "en")).toBe("/en/legal/tokusho");
    expect(localizedPathname("/support", "en")).toBe("/en/support");
  });

  it("leaves funnel routes unprefixed", () => {
    // The funnel has no /en routes — prefixing would 404.
    expect(localizedPathname("/shelf/new", "en")).toBe("/shelf/new");
    expect(localizedPathname("/library", "en")).toBe("/library");
  });

  it("strips the prefix when switching back to Japanese", () => {
    expect(localizedPathname("/en", "ja")).toBe("/");
    expect(localizedPathname("/en/legal/privacy", "ja")).toBe("/legal/privacy");
    expect(localizedPathname("/en/legal/tokusho", "ja")).toBe("/legal/tokusho");
    expect(localizedPathname("/library", "ja")).toBe("/library");
  });

  it("is idempotent for a path already in the target locale", () => {
    expect(localizedPathname("/en/support", "en")).toBe("/en/support");
    expect(localizedPathname("/support", "ja")).toBe("/support");
  });
});
