// Locale resolution for API routes, which render no React tree and therefore
// cannot use `getLocale()`. Pair it with
// `getTranslations({locale, namespace: "errors"})` to localize responses.

import { DEFAULT_LOCALE, isSupportedLocale, type SupportedLocale } from "./i18n";
import {
  LOCALE_HEADER_NAME,
  localeFromAcceptLanguage,
  localeFromCookieHeader,
} from "./localeResolution";

/**
 * Resolves the request locale from headers only, so it works with both
 * `NextRequest` and a plain `Request`.
 *
 * `x-locale` is set by the middleware, which has already applied the URL-prefix
 * rule. A client could forge that header, but the value is validated against
 * SUPPORTED_LOCALES and only selects which translation of a message is
 * returned — it grants no access and changes no behaviour.
 */
export function getLocaleFromRequest(request: { headers: Headers }): SupportedLocale {
  const fromMiddleware = request.headers.get(LOCALE_HEADER_NAME);
  if (fromMiddleware && isSupportedLocale(fromMiddleware)) {
    return fromMiddleware;
  }

  return (
    localeFromCookieHeader(request.headers.get("cookie")) ??
    localeFromAcceptLanguage(request.headers.get("accept-language")) ??
    DEFAULT_LOCALE
  );
}
