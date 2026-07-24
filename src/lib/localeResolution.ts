// Locale resolution shared by every entry point that needs to know the request
// language: the middleware (edge), the next-intl request config (RSC) and the
// API routes. Kept free of Next.js imports so all three can share one rule set
// and so the precedence can be unit-tested directly.
//
// Precedence (decided 2026-07-25): URL prefix > NEXT_LOCALE cookie >
// Accept-Language > DEFAULT_LOCALE. The URL wins because `/en`, `/en/legal` and
// `/en/support` already exist as real routes — a visitor landing there from
// search or a shared link has no cookie yet, and falling back to Japanese chrome
// is exactly the drop-off this work removes.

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
 */
export function localeFromPathname(pathname: string): SupportedLocale | null {
  const segment = pathname.split("/")[1]?.toLowerCase();
  return segment === "en" ? "en" : null;
}

/** Reads NEXT_LOCALE out of a raw `Cookie:` header value. */
export function localeFromCookieHeader(
  cookieHeader: string | null | undefined
): SupportedLocale | null {
  if (!cookieHeader) return null;

  for (const part of cookieHeader.split(";")) {
    const separator = part.indexOf("=");
    if (separator === -1) continue;
    if (part.slice(0, separator).trim() !== LOCALE_COOKIE_NAME) continue;

    const value = decodeURIComponent(part.slice(separator + 1).trim());
    return isSupportedLocale(value) ? value : null;
  }
  return null;
}

/**
 * Highest-quality supported language from an `Accept-Language` header.
 * `ja,en-US;q=0.9` → "ja"; `fr,en;q=0.8` → "en"; `fr` → null.
 */
export function localeFromAcceptLanguage(
  acceptLanguage: string | null | undefined
): SupportedLocale | null {
  if (!acceptLanguage) return null;

  const candidates = acceptLanguage
    .split(",")
    .map((entry, index) => {
      const [tag, ...params] = entry.split(";");
      const qParam = params.find((param) => param.trim().startsWith("q="));
      const quality = qParam ? Number.parseFloat(qParam.trim().slice(2)) : 1;
      return {
        // "en-US" and "en_us" both narrow to the "en" base tag.
        base: tag.trim().toLowerCase().replace(/_/g, "-").split("-")[0],
        quality: Number.isFinite(quality) ? quality : 0,
        // Preserves header order between equal q-values, which `sort` alone
        // would not guarantee for every engine.
        index,
      };
    })
    .filter((candidate) => candidate.quality > 0 && isSupportedLocale(candidate.base))
    .sort((a, b) => b.quality - a.quality || a.index - b.index);

  const best = candidates[0]?.base;
  return best && isSupportedLocale(best) ? best : null;
}

/**
 * Paths that exist in both languages (`/legal` ↔ `/en/legal`). The funnel
 * (/shelf, /interview, …) is intentionally absent: it has no /en routes and
 * takes its language from the cookie, so those paths must never be prefixed.
 * `/legal/tokusho` is JA-only and likewise stays unprefixed.
 */
const EN_MIRRORED_PATHS = new Set(["/", "/legal", "/legal/privacy", "/support"]);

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
