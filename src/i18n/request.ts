// next-intl request configuration. Lives at the default path next-intl probes
// (`./src/i18n/request.ts`), so `createNextIntlPlugin()` needs no explicit path.
//
// The URL-prefix rule (`/en...`) can only be applied in the middleware, because
// server components have no reliable access to the pathname. The middleware
// therefore resolves the locale once and forwards it via the `x-locale` request
// header; everything below is the fallback for requests the middleware matcher
// skips.

import { cookies, headers } from "next/headers";
import { getRequestConfig } from "next-intl/server";
import { DEFAULT_LOCALE, isSupportedLocale, type SupportedLocale } from "@/lib/i18n";
import {
  LOCALE_COOKIE_NAME,
  LOCALE_HEADER_NAME,
  localeFromAcceptLanguage,
} from "@/lib/localeResolution";

// Explicit per-locale loaders rather than a templated `import()`: this keeps the
// bundler from having to build a context module over the whole directory. Each
// locale's catalog is aggregated from per-namespace files by messages/{locale}.ts.
const messageLoaders: Record<SupportedLocale, () => Promise<{ default: Record<string, unknown> }>> =
  {
    ja: () => import("../messages/ja"),
    en: () => import("../messages/en"),
  };

// Dates are rendered on Cloudflare Workers (UTC) and again in the reader's
// browser. Without a fixed zone the two disagree after 15:00 UTC (a book
// "made yesterday") and React reports a hydration mismatch (UX-18). The
// service runs in Japan, and the shelf countdowns already use Asia/Tokyo.
// Event dates stored as UTC midnight keep passing timeZone: "UTC" explicitly.
const TIME_ZONE = "Asia/Tokyo";

async function resolveRequestLocale(): Promise<SupportedLocale> {
  const headerList = await headers();

  const fromMiddleware = headerList.get(LOCALE_HEADER_NAME);
  if (fromMiddleware && isSupportedLocale(fromMiddleware)) {
    return fromMiddleware;
  }

  const cookieLocale = (await cookies()).get(LOCALE_COOKIE_NAME)?.value;
  if (cookieLocale && isSupportedLocale(cookieLocale)) {
    return cookieLocale;
  }

  return (
    localeFromAcceptLanguage(headerList.get("accept-language")) ?? DEFAULT_LOCALE
  );
}

export default getRequestConfig(async ({ locale }) => {
  // An explicit `getTranslations({locale})` — used by API routes, which have no
  // rendering context — always wins over request-derived detection.
  const resolved =
    locale && isSupportedLocale(locale) ? locale : await resolveRequestLocale();

  return {
    locale: resolved,
    timeZone: TIME_ZONE,
    messages: (await messageLoaders[resolved]()).default,
  };
});
