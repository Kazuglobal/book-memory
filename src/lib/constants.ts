import type { LocalizedText } from "./i18n";

// --- Illustration Styles (Single Source of Truth) ---
// label/description are user-facing and therefore localized; promptModifier is
// injected into Gemini prompts and stays English-only.
export const ILLUSTRATION_STYLES = {
  watercolor: {
    label: { ja: "水彩画", en: "Watercolor" },
    description: {
      ja: "やわらかなタッチの水彩イラスト",
      en: "Soft, gentle watercolor artwork",
    },
    promptModifier:
      "soft watercolor illustration, gentle pastel colors, translucent wet-on-wet washes, hand-painted texture on cold-press paper, thin delicate outlines, soft diffused daylight, warm nostalgic atmosphere",
  },
  storybook: {
    label: { ja: "絵本風", en: "Storybook" },
    description: {
      ja: "あたたかみのある絵本スタイル",
      en: "Warm children's picture-book style",
    },
    promptModifier:
      "warm children's picture book illustration, soft digital painting with flat gentle shading, gentle rounded shapes, cozy muted colors, soft warm ambient light, friendly atmosphere",
  },
  showa_retro: {
    label: { ja: "昭和レトロ", en: "Showa retro" },
    description: {
      ja: "なつかしい昭和の雰囲気",
      en: "Nostalgic 1960s Japan mood",
    },
    promptModifier:
      "Japanese Showa-era retro illustration, 1960s hand-printed poster look, nostalgic warm faded tones, slightly grainy paper texture, simple bold shapes, soft afternoon light, vintage Japanese aesthetic",
  },
  ukiyoe: {
    label: { ja: "浮世絵風", en: "Ukiyo-e" },
    description: {
      ja: "和風の浮世絵タッチ",
      en: "Traditional woodblock-print look",
    },
    promptModifier:
      "Japanese ukiyo-e woodblock print style, bold uniform outlines, flat color planes, limited traditional pigment palette, washi paper texture, Edo-period aesthetic",
  },
  manga: {
    label: { ja: "マンガ風", en: "Manga" },
    description: {
      ja: "日本のマンガスタイル",
      en: "Japanese manga style",
    },
    promptModifier:
      "Japanese manga illustration, clean uniform ink lines, consistent line weight, screen tones for shading, expressive composition, white paper background",
  },
  oil_painting: {
    label: { ja: "油絵風", en: "Oil painting" },
    description: {
      ja: "重厚な油彩タッチ",
      en: "Rich, textured oil-paint strokes",
    },
    promptModifier:
      "rich oil painting, textured impasto brushstrokes, visible canvas grain, deep warm palette, soft directional window light, classical realism",
  },
  pencil_sketch: {
    label: { ja: "鉛筆スケッチ", en: "Pencil sketch" },
    description: {
      ja: "やさしい鉛筆画",
      en: "Gentle hand-drawn pencil artwork",
    },
    promptModifier:
      "gentle pencil sketch, soft graphite shading on lightly textured paper, delicate consistent line work, monochrome warm gray tones, hand-drawn feel",
  },
  pixel_art: {
    label: { ja: "ドット絵", en: "Pixel art" },
    description: {
      ja: "レトロゲーム風ドット絵",
      en: "Retro video-game pixel style",
    },
    promptModifier:
      "pixel art, retro 16-bit game aesthetic, limited fixed color palette, crisp clean pixels, subtle dithered shading, flat scenic backgrounds",
  },
  anime_fantasy: {
    label: { ja: "ファンタジーアニメ調", en: "Fantasy anime" },
    description: {
      ja: "幻想的なアニメスタイル",
      en: "Dreamy, fantastical anime style",
    },
    promptModifier:
      "fantasy anime style, clean cel shading, lush painterly nature backgrounds, soft glowing light with gentle bloom, dreamy pastel atmosphere",
  },
  ink_wash: {
    label: { ja: "水墨画", en: "Ink wash" },
    description: {
      ja: "墨と和紙の風合い",
      en: "Sumi-e ink on washi paper",
    },
    promptModifier:
      "East Asian ink wash painting, sumi-e style, monochrome ink gradients, expressive minimal brushstrokes, rice paper texture, generous negative space",
  },
  crayon: {
    label: { ja: "クレヨン画", en: "Crayon" },
    description: {
      ja: "こどもが描いたような温かみ",
      en: "Warm, childlike crayon strokes",
    },
    promptModifier:
      "crayon drawing style, bold colorful waxy strokes, visible textured paper grain, simple naive shapes, bright cheerful colors, childlike warmth",
  },
  pop_art: {
    label: { ja: "ポップアート", en: "Pop art" },
    description: {
      ja: "カラフルでポップ",
      en: "Bold and colorful pop art",
    },
    promptModifier:
      "bold pop art style, vibrant saturated colors, halftone dot shading, thick black outlines, flat graphic composition, 1960s screen-print look",
  },
} as const satisfies Record<
  string,
  { label: LocalizedText; description: LocalizedText; promptModifier: string }
>;

export type IllustrationStyle = keyof typeof ILLUSTRATION_STYLES;

// --- Free Mini-Book Plan ---
export const FREE_PLAN_KEY = "free" as const;
export type FreePlanKey = typeof FREE_PLAN_KEY;
export const FREE_BOOK_PAGES = 2;
export const FREE_BOOK_DAILY_LIMIT_DEFAULT = 300;
// Reserved non-deliverable address stored on ¥0 free-book Payment rows so
// email-based book recovery never matches or leaks free books.
export const FREE_BOOK_PLACEHOLDER_EMAIL = "free@omoidana.invalid";

export function isFreePlan(plan: string): plan is FreePlanKey {
  return plan === FREE_PLAN_KEY;
}

// --- Pricing Plans ---
export const PRICING_PLANS = {
  light: { label: { ja: "ライト", en: "Light" }, pages: 6, priceYen: 680 },
  standard: { label: { ja: "スタンダード", en: "Standard" }, pages: 10, priceYen: 980 },
  premium: { label: { ja: "プレミアム", en: "Premium" }, pages: 16, priceYen: 1480 },
} as const satisfies Record<
  string,
  { label: LocalizedText; pages: number; priceYen: number }
>;

export type PricingPlan = keyof typeof PRICING_PLANS;

// --- Custom Plan ---
export const CUSTOM_PLAN_KEY = "custom" as const;
export type CustomPlanKey = typeof CUSTOM_PLAN_KEY;
export type CheckoutPlan = PricingPlan | CustomPlanKey;

// カスタム（一代記）プラン: 同窓会で「厚い本にして見せたい」層向けに、premium の先を
// 1ページ ¥80 で延長する（17-30p, 最大 ¥2,600）。
// basePriceYen=200 は premium(16p/¥1,480)と境界で連続するよう設定: 200 + 80*16 = 1480。
// premium 16p/¥1,480 → custom 17p/¥1,560 と段差なく連続する。
// maxPages は監査 H-2 で 40→20 に引き下げ後、Vercel Pro 化（maxDuration=600s）と
// GEMINI_IMAGE_CONCURRENCY=4 を前提に 30 へ拡大（2026-06-11）。
// 30p の見積り: アンカー1巡 + ceil(29/4)=8巡 ≒ 9巡 × ~25s + 本文生成 ≒ 250〜300s ≪ 600s。
// stale watchdog（12分=720s）は maxDuration より長く、返金判定は維持される。
// これ以上の拡大は生成ジョブ化（ロードマップ Phase 3）とセットで行うこと。
export const CUSTOM_PLAN_CONFIG = {
  label: { ja: "カスタム", en: "Custom" },
  minPages: 17,
  maxPages: 30,
  basePriceYen: 200,
  perPagePriceYen: 80,
} as const;

export function calculateCustomPriceYen(pageCount: number): number {
  return CUSTOM_PLAN_CONFIG.basePriceYen + CUSTOM_PLAN_CONFIG.perPagePriceYen * pageCount;
}

export function isCustomPlan(plan: string): plan is CustomPlanKey {
  return plan === CUSTOM_PLAN_KEY;
}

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

// --- Shelf Pack (幹事まとめ払い) ---
// 幹事がシェルフ単位で N 人分のプランを前払いする。単価は通常プランと同じ
// （割引は将来のプロモーション施策で検討）。
export const SHELF_PACK_CONFIG = {
  minSeats: 2,
  maxSeats: 50,
} as const;

// --- Interview Config ---
// 卒業後の歩みインタビューは「基本5問・約3分」で完結し、深掘りは+2問まで。
// RECOMMENDED は UI の残数表示・プロンプトの基本構成、MAX は自動完了の上限。
export const INTERVIEW_MIN_TURNS = 3;
export const INTERVIEW_RECOMMENDED_TURNS = 5;
export const INTERVIEW_MAX_TURNS = 7;
// Share links no longer expire in practice. Existing access-control flows still
// compare against `expiresAt`, so we set it 100 years out instead of removing
// the column/checks.
export const SHARE_EXPIRY_DAYS = 36500;
