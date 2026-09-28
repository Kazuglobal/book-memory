// Locale resolution shared by every entry point that needs to know the request
// language: the middleware (edge), the next-intl request config (RSC) and the
// API routes. Kept free of Next.js imports so all three can share one rule set
// and so the precedence can be unit-tested directly.
//
// Precedence (decided 2026-07-25): URL prefix > NEXT_LOCALE cookie >
// Accept-Language > DEFAULT_LOCALE. The URL wins because `/en`, `/en/legal`
// and `/en/support`
// already exist as real routes — a visitor landing there from search or a shared
// link has no cookie yet, and falling back to Japanese chrome is exactly the
// drop-off this work removes.
//
// Accept-Language is the final request-derived fallback now that the funnel and
// public deep-link routes are translated. This matters for first-time visitors
// opening `/join`, `/share`, `/shelf`, or recovery links without a locale cookie.

import { DEFAULT_LOCALE, isSupportedLocale, type SupportedLocale } from "./i18n";

export const LOCALE_COOKIE_NAME = "NEXT_LOCALE";

/**
 * Request header the middleware uses to hand the resolved locale to server
 * components. Server components cannot read the pathname, so the URL-prefix
 * rule can only be applied in the middleware.
 */
export const LOCALE_HEADER_NAME = "x-locale";

export const LOCALE_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

/**
 * Locale carried by the URL itself. Japanese deliberately has no prefix (it
 * lives at the unprefixed root), so only `/en...` returns a value.
 *
 * The comparison is case-sensitive on purpose: Next.js routing is, so `/EN`
 * is a 404 and must not be treated as an English page — otherwise a typo'd or
 * crawled URL would burn a year-long `en` cookie on a route that never renders.
 */
export function localeFromPathname(pathname: string): SupportedLocale | null {
  return pathname.split("/")[1] === "en" ? "en" : null;
}

/**
 * Reads NEXT_LOCALE out of a raw `Cookie:` header value.
 *
 * The value is matched raw, never percent-decoded: locale codes contain no
 * characters that need escaping, and `decodeURIComponent` throws `URIError` on
 * malformed input like `NEXT_LOCALE=%`. Since this runs in the middleware on
 * every request, one such cookie — settable by any same-origin script — would
 * turn every page and API route into a 500 until the user cleared it by hand.
 */
export function localeFromCookieHeader(
  cookieHeader: string | null | undefined
): SupportedLocale | null {
  if (!cookieHeader) return null;

  for (const part of cookieHeader.split(";")) {
    const separator = part.indexOf("=");
    if (separator === -1) continue;
    if (part.slice(0, separator).trim() !== LOCALE_COOKIE_NAME) continue;

    const value = part.slice(separator + 1).trim();
    return isSupportedLocale(value) ? value : null;
  }
  return null;
}

/**
 * Selects the supported language with the highest Accept-Language quality.
 * Unsupported ranges and q=0 entries are ignored; equal qualities retain the
 * browser-provided order. Region subtags resolve through their primary tag.
 */
export function localeFromAcceptLanguage(
  acceptLanguage: string | null | undefined
): SupportedLocale | null {
  if (!acceptLanguage) return null;

  let bestLocale: SupportedLocale | null = null;
  let bestQuality = -1;

  for (const entry of acceptLanguage.split(",")) {
    const [rawRange, ...rawParameters] = entry.trim().split(";");
    const primaryTag = rawRange.trim().toLowerCase().split("-")[0];
    if (!isSupportedLocale(primaryTag)) continue;

    let quality = 1;
    const qualityParameter = rawParameters.find((parameter) =>
      parameter.trim().toLowerCase().startsWith("q=")
    );
    if (qualityParameter) {
      const parsed = Number(qualityParameter.trim().slice(2));
      quality = Number.isFinite(parsed) && parsed >= 0 && parsed <= 1 ? parsed : 0;
    }

    if (quality > 0 && quality > bestQuality) {
      bestLocale = primaryTag;
      bestQuality = quality;
    }
  }

  return bestLocale;
}

/**
 * Paths that exist in both languages (`/legal` ↔ `/en/legal`). The funnel
 * (/shelf, /interview, …) is intentionally absent: it has no /en routes and
 * takes its language from the cookie, so those paths must never be prefixed.
 */
const EN_MIRRORED_PATHS = new Set([
  "/",
  "/legal",
  "/legal/privacy",
  "/legal/terms",
  "/legal/tokusho",
  "/support",
]);

/**
 * Rewrites a pathname to its counterpart in `locale`, or returns it unchanged
 * when the route is not mirrored. Used by the language switch so that flipping
 * the language on `/en/legal` actually leaves the URL-prefixed route — the
 * cookie alone could not win there, since the URL takes precedence.
 */
export function localizedPathname(pathname: string, locale: SupportedLocale): string {
  const basePath = pathname.startsWith("/en/")
    ? pathname.slice("/en".length)
    : pathname === "/en"
      ? "/"
      : pathname;

  if (locale === "ja" || !EN_MIRRORED_PATHS.has(basePath)) {
    return basePath;
  }
  return basePath === "/" ? "/en" : `/en${basePath}`;
}

export interface LocaleResolutionInput {
  /** Request pathname, e.g. "/en/legal". Omit where no URL is available. */
  pathname?: string | null;
  /** Raw `Cookie:` header value. */
  cookieHeader?: string | null;
  /** Raw `Accept-Language:` header value. */
  acceptLanguage?: string | null;
}

export function resolveLocale({
  pathname,
  cookieHeader,
  acceptLanguage,
}: LocaleResolutionInput): SupportedLocale {
  return (
    (pathname ? localeFromPathname(pathname) : null) ??
    localeFromCookieHeader(cookieHeader) ??
    localeFromAcceptLanguage(acceptLanguage) ??
    DEFAULT_LOCALE
  );
}
