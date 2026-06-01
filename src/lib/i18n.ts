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

export const marketingCopy = {
  ja: {
    appName: "おもいでえほん",
    headline: "再会を、あとからも読み返せる一冊に。",
    lead:
      "幹事が本棚をつくって招待URLを送るだけ。参加者の思い出をインタビューし、絵本として共有できます。",
    primaryCta: "本棚をつくる",
    secondaryCta: "マイライブラリ",
    privacy: "プライバシーポリシー",
    legal: "特定商取引法に基づく表記",
  },
  en: {
    appName: "Omoide Ehon",
    headline: "Turn reunion stories into picture books people can revisit.",
    lead:
      "Create a shared bookshelf, invite participants, collect their stories through an interview, and publish each memory as a private picture book.",
    primaryCta: "Create a bookshelf",
    secondaryCta: "My library",
    privacy: "Privacy Policy",
    legal: "Legal Disclosure",
  },
} as const;

