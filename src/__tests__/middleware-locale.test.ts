// The middleware is the only place that sees the pathname, so it owns locale
// resolution for the whole app — and it runs on every page and API request.
// These cover the two ways that goes wrong: throwing (site-wide 500) and
// overwriting a language the visitor chose on purpose.

import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { middleware } from "@/middleware";
import { LOCALE_COOKIE_NAME, LOCALE_HEADER_NAME } from "@/lib/localeResolution";

function requestFor(path: string, headers: Record<string, string> = {}) {
  return new NextRequest(`https://omoide-ehon.test${path}`, { headers });
}

/** The locale the middleware forwards to server components. */
function forwardedLocale(response: Response): string | null {
  return response.headers.get(`x-middleware-request-${LOCALE_HEADER_NAME}`);
}

describe("middleware locale resolution", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("resolves /en from the URL and seeds the cookie for the funnel", () => {
    const response = middleware(requestFor("/en"));

    expect(forwardedLocale(response)).toBe("en");
    // The funnel has no /en routes, so without this the English CTA would land
    // visitors on Japanese screens.
    expect(response.cookies.get(LOCALE_COOKIE_NAME)?.value).toBe("en");
  });

  it("does not overwrite a language the visitor already chose", () => {
    // Someone reading /en who switched to Japanese must stay Japanese;
    // re-stamping on every /en request would silently undo that on reload.
    const response = middleware(
      requestFor("/en", { cookie: `${LOCALE_COOKIE_NAME}=ja` })
    );

    expect(response.cookies.get(LOCALE_COOKIE_NAME)).toBeUndefined();
    // The URL still wins for the page being rendered right now.
    expect(forwardedLocale(response)).toBe("en");
  });

  it("carries the cookie locale into the unprefixed funnel", () => {
    const response = middleware(
      requestFor("/shelf/new", { cookie: `${LOCALE_COOKIE_NAME}=en` })
    );

    expect(forwardedLocale(response)).toBe("en");
    expect(response.cookies.get(LOCALE_COOKIE_NAME)).toBeUndefined();
  });

  it("uses Accept-Language for a first visit to an unprefixed translated route", () => {
    const response = middleware(
      requestFor("/share/example", { "accept-language": "en-US,en;q=0.9" })
    );

    expect(forwardedLocale(response)).toBe("en");
  });

  it("survives a malformed NEXT_LOCALE cookie on every route", () => {
    // decodeURIComponent("%") throws; unhandled here it would 500 the entire
    // site — including the pages that could clear the cookie.
    for (const path of ["/", "/en", "/shelf/new", "/api/books", "/checkout/success"]) {
      const request = requestFor(path, {
        cookie: `sid=abc; ${LOCALE_COOKIE_NAME}=%; theme=dark`,
      });
      expect(() => middleware(request), `path: ${path}`).not.toThrow();
    }
  });

  it("keeps resolving the locale when CSP is off", () => {
    vi.stubEnv("CSP_MODE", "off");
    const response = middleware(requestFor("/en"));

    expect(forwardedLocale(response)).toBe("en");
    expect(response.headers.get("Content-Security-Policy")).toBeNull();
    expect(response.headers.get("Content-Security-Policy-Report-Only")).toBeNull();
  });

  it("still emits the nonce policy when CSP is enforced", () => {
    vi.stubEnv("CSP_MODE", "enforce");
    const response = middleware(requestFor("/en"));

    const csp = response.headers.get("Content-Security-Policy");
    expect(csp).toContain("'strict-dynamic'");
    expect(csp).toContain("'nonce-");
    expect(response.headers.get("x-middleware-request-x-nonce")).toBeTruthy();
    expect(forwardedLocale(response)).toBe("en");
  });

  it("leaves only the standalone admin route to its own policy", () => {
    vi.stubEnv("CSP_MODE", "enforce");
    const admin = middleware(requestFor("/admin/usage?days=7"));
    expect(admin.headers.get("Content-Security-Policy")).toBeNull();
    expect(forwardedLocale(admin)).toBeNull();
    const other = middleware(requestFor("/admin/usage-other"));
    expect(other.headers.get("Content-Security-Policy")).toContain("'strict-dynamic'");
  });

  it("reports without enforcing in report-only mode", () => {
    vi.stubEnv("CSP_MODE", "report-only");
    const response = middleware(requestFor("/"));

    expect(response.headers.get("Content-Security-Policy-Report-Only")).toContain(
      "'nonce-"
    );
    expect(response.headers.get("Content-Security-Policy")).toBeNull();
  });
});
