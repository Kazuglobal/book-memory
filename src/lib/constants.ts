import type { IllustrationStyle } from "@/types";

// --- Color Palette ---
export const COLORS = {
  washi: "#F5F0E8",
  washiDark: "#E8E0D0",
  shu: "#C0392B",
  shuLight: "#E74C3C",
  sumi: "#2C2C2C",
  sumiLight: "#4A4A4A",
  rokusho: "#4A7C59",
  rokushoLight: "#5D9A6E",
  cream: "#FFF8F0",
} as const;

// --- Illustration Styles ---
export const ILLUSTRATION_STYLES: Record<
  IllustrationStyle,
  { label: string; description: string; promptModifier: string }
> = {
  watercolor: {
    label: "水彩画",
    description: "やわらかなタッチの水彩イラスト",
    promptModifier:
      "soft watercolor illustration, gentle pastel colors, hand-painted texture, warm nostalgic atmosphere",
  },
  storybook: {
    label: "絵本風",
    description: "あたたかみのある絵本スタイル",
    promptModifier:
      "warm children's picture book illustration, soft digital painting, friendly atmosphere, gentle rounded shapes",
  },
  showa_retro: {
    label: "昭和レトロ",
    description: "なつかしい昭和の雰囲気",
    promptModifier:
      "Japanese Showa-era retro illustration, nostalgic warm tones, vintage Japanese aesthetic, 1960s illustration style",
  },
};

// --- Interview Config ---
export const INTERVIEW_MAX_TURNS = 5;
export const SHARE_EXPIRY_DAYS = 30;
