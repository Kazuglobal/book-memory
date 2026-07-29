export const SUPPORTED_LOCALES = ["ja", "en"] as const;

export type SupportedLocale = (typeof SUPPORTED_LOCALES)[number];

export const DEFAULT_LOCALE: SupportedLocale = "ja";

export function isSupportedLocale(value: string): value is SupportedLocale {
  return SUPPORTED_LOCALES.includes(value as SupportedLocale);
}

export const localeLabels: Record<SupportedLocale, string> = {
  ja: "日本語",
  en: "English",
};

/**
 * A user-facing string carried in code (not in the message catalogs) — used for
 * data-like constants such as plan/style labels where the value lives next to
 * non-translatable fields (prices, prompt modifiers).
 */
export interface LocalizedText {
  ja: string;
  en: string;
}

export function pickText(text: LocalizedText, locale: SupportedLocale): string {
  return text[locale];
}

