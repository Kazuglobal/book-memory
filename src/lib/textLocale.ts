import type { SupportedLocale } from "./i18n";

// Hiragana, katakana (full- and half-width) and CJK ideographs.
const JAPANESE_SCRIPT = /[぀-ヿㇰ-ㇿ㐀-䶿一-鿿ｦ-ﾟ]/;

export function containsJapaneseScript(text: string): boolean {
  return JAPANESE_SCRIPT.test(text);
}

/**
 * Books do not store the locale they were generated in, so the language of
 * stored page text is inferred from its script. Only ja and en are supported:
 * ja text always contains kana or kanji, generated en text does not. A wrong
 * guess only ever makes the caller regenerate instead of reuse.
 */
export function textMatchesLocale(text: string, locale: SupportedLocale): boolean {
  const japanese = containsJapaneseScript(text);
  return locale === "ja" ? japanese : !japanese;
}
