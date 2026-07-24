import { describe, expect, it } from "vitest";
import { getLocaleFromRequest } from "@/lib/requestLocale";
import { LOCALE_COOKIE_NAME, LOCALE_HEADER_NAME } from "@/lib/localeResolution";

function requestWith(headers: Record<string, string>) {
  return { headers: new Headers(headers) };
}

describe("getLocaleFromRequest", () => {
  it("trusts the locale the middleware resolved", () => {
    // The middleware has already applied the URL-prefix rule, which an API
    // route cannot see for itself.
    expect(getLocaleFromRequest(requestWith({ [LOCALE_HEADER_NAME]: "en" }))).toBe("en");
  });

  it("ignores an unsupported x-locale instead of trusting it", () => {
    expect(
      getLocaleFromRequest(
        requestWith({
          [LOCALE_HEADER_NAME]: "fr",
          cookie: `${LOCALE_COOKIE_NAME}=en`,
        })
      )
    ).toBe("en");
  });

  it("falls back to the cookie when the middleware header is absent", () => {
    expect(
      getLocaleFromRequest(requestWith({ cookie: `${LOCALE_COOKIE_NAME}=en` }))
    ).toBe("en");
  });

  it("defaults to Japanese rather than reading Accept-Language", () => {
    // API responses must match the language of the page that called them, and
    // the page never infers its locale from Accept-Language either.
    expect(
      getLocaleFromRequest(requestWith({ "accept-language": "en-US,en;q=0.9" }))
    ).toBe("ja");
    expect(getLocaleFromRequest(requestWith({}))).toBe("ja");
  });

  it("does not throw on a malformed NEXT_LOCALE cookie", () => {
    // Same site-wide-500 hazard as the middleware path.
    expect(() =>
      getLocaleFromRequest(requestWith({ cookie: `${LOCALE_COOKIE_NAME}=%` }))
    ).not.toThrow();
    expect(getLocaleFromRequest(requestWith({ cookie: `${LOCALE_COOKIE_NAME}=%` }))).toBe(
      "ja"
    );
  });

  it("prefers the middleware header over a stale cookie", () => {
    expect(
      getLocaleFromRequest(
        requestWith({
          [LOCALE_HEADER_NAME]: "en",
          cookie: `${LOCALE_COOKIE_NAME}=ja`,
        })
      )
    ).toBe("en");
  });
});
