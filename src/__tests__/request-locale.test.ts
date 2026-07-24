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

  it("falls back to Accept-Language, then to Japanese", () => {
    expect(
      getLocaleFromRequest(requestWith({ "accept-language": "en-US,en;q=0.9" }))
    ).toBe("en");
    expect(getLocaleFromRequest(requestWith({ "accept-language": "fr" }))).toBe("ja");
    expect(getLocaleFromRequest(requestWith({}))).toBe("ja");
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
