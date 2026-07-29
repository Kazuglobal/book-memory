// Localized user-facing error/message strings for API routes.
//
// API routes render no React tree, so they cannot use next-intl's
// `getTranslations()` from a request context. Instead, resolve the locale with
// `getLocaleFromRequest(request)` (src/lib/requestLocale.ts) and pass it here.
// This module is edge-safe: it uses use-intl's `createTranslator` directly and
// never touches `next/headers`.
//
// The ja catalog is the source of truth: every value must stay byte-identical
// to the historical hard-coded API strings (existing tests assert them), except
// where a template literal was converted to ICU arguments ({min}, {max}, ...).

import { createTranslator } from "use-intl";
import type { SupportedLocale } from "@/lib/i18n";
import enErrors from "@/messages/en/errors.json";
import jaErrors from "@/messages/ja/errors.json";

type ErrorMessages = typeof jaErrors;

/** Dot-joined leaf keys of the errors catalog, e.g. "interview.notFound". */
type DotKeys<T> = {
  [K in keyof T & string]: T[K] extends string
    ? K
    : `${K}.${DotKeys<T[K]>}`;
}[keyof T & string];

export type ApiErrorKey = DotKeys<ErrorMessages>;

const messagesByLocale: Record<SupportedLocale, ErrorMessages> = {
  ja: jaErrors,
  // i18n.test.ts asserts key parity between the ja and en catalogs, so the
  // structural cast is safe.
  en: enErrors as ErrorMessages,
};

function buildTranslator(locale: SupportedLocale) {
  return createTranslator({
    locale,
    messages: { errors: messagesByLocale[locale] },
    namespace: "errors",
  });
}

const translators: Record<SupportedLocale, ReturnType<typeof buildTranslator>> =
  {
    ja: buildTranslator("ja"),
    en: buildTranslator("en"),
  };

/**
 * Returns the localized API error/message text for `key`.
 *
 * ICU arguments (e.g. `{max}`) are passed via `values`. Numbers are rendered
 * through the locale's number format — pass counts below 1000 as numbers, or
 * pre-format larger values as strings to avoid grouping separators.
 */
export function apiErrorText(
  locale: SupportedLocale,
  key: ApiErrorKey,
  values?: Record<string, string | number | Date>
): string {
  return translators[locale](key, values);
}
