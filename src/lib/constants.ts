// --- Illustration Styles (Single Source of Truth) ---
export const ILLUSTRATION_STYLES = {
  watercolor: {
    label: "水彩画",
    description: "やわらかなタッチの水彩イラスト",
    promptModifier:
      "soft watercolor illustration, gentle pastel colors, translucent wet-on-wet washes, hand-painted texture on cold-press paper, thin delicate outlines, soft diffused daylight, warm nostalgic atmosphere",
  },
  storybook: {
    label: "絵本風",
    description: "あたたかみのある絵本スタイル",
    promptModifier:
      "warm children's picture book illustration, soft digital painting with flat gentle shading, gentle rounded shapes, cozy muted colors, soft warm ambient light, friendly atmosphere",
  },
  showa_retro: {
    label: "昭和レトロ",
    description: "なつかしい昭和の雰囲気",
    promptModifier:
      "Japanese Showa-era retro illustration, 1960s hand-printed poster look, nostalgic warm faded tones, slightly grainy paper texture, simple bold shapes, soft afternoon light, vintage Japanese aesthetic",
  },
  ukiyoe: {
    label: "浮世絵風",
    description: "和風の浮世絵タッチ",
    promptModifier:
      "Japanese ukiyo-e woodblock print style, bold uniform outlines, flat color planes, limited traditional pigment palette, washi paper texture, Edo-period aesthetic",
  },
  manga: {
    label: "マンガ風",
    description: "日本のマンガスタイル",
    promptModifier:
      "Japanese manga illustration, clean uniform ink lines, consistent line weight, screen tones for shading, expressive composition, white paper background",
  },
  oil_painting: {
    label: "油絵風",
    description: "重厚な油彩タッチ",
    promptModifier:
      "rich oil painting, textured impasto brushstrokes, visible canvas grain, deep warm palette, soft directional window light, classical realism",
  },
  pencil_sketch: {
    label: "鉛筆スケッチ",
    description: "やさしい鉛筆画",
    promptModifier:
      "gentle pencil sketch, soft graphite shading on lightly textured paper, delicate consistent line work, monochrome warm gray tones, hand-drawn feel",
  },
  pixel_art: {
    label: "ドット絵",
    description: "レトロゲーム風ドット絵",
    promptModifier:
      "pixel art, retro 16-bit game aesthetic, limited fixed color palette, crisp clean pixels, subtle dithered shading, flat scenic backgrounds",
  },
  anime_fantasy: {
    label: "ファンタジーアニメ調",
    description: "幻想的なアニメスタイル",
    promptModifier:
      "fantasy anime style, clean cel shading, lush painterly nature backgrounds, soft glowing light with gentle bloom, dreamy pastel atmosphere",
  },
  ink_wash: {
    label: "水墨画",
    description: "墨と和紙の風合い",
    promptModifier:
      "East Asian ink wash painting, sumi-e style, monochrome ink gradients, expressive minimal brushstrokes, rice paper texture, generous negative space",
  },
  crayon: {
    label: "クレヨン画",
    description: "こどもが描いたような温かみ",
    promptModifier:
      "crayon drawing style, bold colorful waxy strokes, visible textured paper grain, simple naive shapes, bright cheerful colors, childlike warmth",
  },
  pop_art: {
    label: "ポップアート",
    description: "カラフルでポップ",
    promptModifier:
      "bold pop art style, vibrant saturated colors, halftone dot shading, thick black outlines, flat graphic composition, 1960s screen-print look",
  },
} as const satisfies Record<
  string,
  { label: string; description: string; promptModifier: string }
>;

export type IllustrationStyle = keyof typeof ILLUSTRATION_STYLES;

// --- Pricing Plans ---
export const PRICING_PLANS = {
  light: { label: "ライト", pages: 4, priceYen: 1280 },
  standard: { label: "スタンダード", pages: 6, priceYen: 2480 },
  premium: { label: "プレミアム", pages: 12, priceYen: 3980 },
} as const;

export type PricingPlan = keyof typeof PRICING_PLANS;

// --- Custom Plan ---
export const CUSTOM_PLAN_KEY = "custom" as const;
export type CustomPlanKey = typeof CUSTOM_PLAN_KEY;
export type CheckoutPlan = PricingPlan | CustomPlanKey;

// カスタム（一代記）プラン: 同窓会で「厚い本にして見せたい」層向けに、premium の先を
// 1ページ ¥300 で延長する（13-20p, 最大 ¥6,380）。
// basePriceYen=380 は premium(12p/¥3,980)と境界で連続するよう設定: 380 + 300*12 = 3980。
// premium 12p/¥3,980 → custom 13p/¥4,280 と段差なく連続する。
// maxPages は監査 H-2 で 40→20 に引き下げ後、Vercel Pro 化（maxDuration=600s）と
// GEMINI_IMAGE_CONCURRENCY=4 を前提に 30 へ拡大（2026-06-11）。
// 30p の見積り: アンカー1巡 + ceil(29/4)=8巡 ≒ 9巡 × ~25s + 本文生成 ≒ 250〜300s ≪ 600s。
// stale watchdog（12分=720s）は maxDuration より長く、返金判定は維持される。
// これ以上の拡大は生成ジョブ化（ロードマップ Phase 3）とセットで行うこと。
export const CUSTOM_PLAN_CONFIG = {
  label: "カスタム",
  minPages: 13,
  maxPages: 30,
  basePriceYen: 380,
  perPagePriceYen: 300,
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
// 近況インタビューは「基本5問・約3分」で完結し、深掘りは+2問まで。
// RECOMMENDED は UI の残数表示・プロンプトの基本構成、MAX は自動完了の上限。
export const INTERVIEW_MIN_TURNS = 3;
export const INTERVIEW_RECOMMENDED_TURNS = 5;
export const INTERVIEW_MAX_TURNS = 7;
// Share links no longer expire in practice. Existing access-control flows still
// compare against `expiresAt`, so we set it 100 years out instead of removing
// the column/checks.
export const SHARE_EXPIRY_DAYS = 36500;
