/**
 * Procedural fallback cover art + title typography for the 3D bookshelf.
 *
 * Self-contained: no three.js / react / next imports. Everything is drawn into
 * a narrow structural subset of `CanvasRenderingContext2D`, so the same code
 * runs against a real canvas, an OffscreenCanvas, or a recording stub in tests.
 *
 * Two jobs:
 *  1. `drawProceduralCover` — a deterministic, warm-paper cover for books whose
 *     AI-generated artwork is missing or failed.
 *  2. `drawCoverTypography` — the title block, also used as an overlay on top of
 *     a real generated cover (`options.scrim`) so the title stays legible.
 */

import { SHELF_COLORS } from "./palette";
import { createRandom } from "./seed";
import {
  createCanvasMeasurer,
  fitTitle,
  wrapText,
  type TextMeasurer,
} from "./textLayout";
import { fitVertical, type VerticalLayout } from "./verticalText";

/** The subset of the 2D canvas API these drawing helpers rely on. */
export type Ctx2D = Pick<
  CanvasRenderingContext2D,
  | "fillStyle"
  | "strokeStyle"
  | "lineWidth"
  | "lineCap"
  | "lineJoin"
  | "font"
  | "textAlign"
  | "textBaseline"
  | "globalAlpha"
  | "save"
  | "restore"
  | "translate"
  | "rotate"
  | "scale"
  | "shadowColor"
  | "shadowBlur"
  | "shadowOffsetY"
  | "beginPath"
  | "closePath"
  | "moveTo"
  | "lineTo"
  | "quadraticCurveTo"
  | "arc"
  | "fill"
  | "stroke"
  | "fillRect"
  | "strokeRect"
  | "fillText"
  | "measureText"
  | "createLinearGradient"
>;

export interface CanvasSize {
  width: number;
  height: number;
}

export interface CoverArtInput {
  id: string;
  title: string;
  authorName: string | null;
  brandLabel: string;
  accentColor?: string;
  /**
   * 背表紙だけの布の色。本体（BookMesh）の布と同じ色にするためのもの。
   * 表紙の自動生成やタイトルの罫には効かない（それは accentColor）。
   */
  spineColor?: string;
  /**
   * 背表紙の面の縦横比（幅 / 高さ）。背表紙のテクスチャは全冊同じ解像度なので、
   * これに合わせて横方向を描き分け、縦書きの字が細い本で潰れないようにする。
   * 省略時はテクスチャの縦横比のまま描く。
   */
  spineAspect?: number;
  /**
   * Optional override for the title (display) font stack. Lets the caller pass
   * the font stack it resolved from CSS custom properties, so the texture
   * matches the DOM. Defaults to `SHELF3D_DISPLAY_FONT`.
   */
  displayFont?: string;
  /** Optional override for the brand/author font stack. Defaults to `SHELF3D_BODY_FONT`. */
  bodyFont?: string;
}

/**
 * Warm-paper palette. Defined once in `./palette` so the 3D materials and the
 * canvas artwork can never drift apart.
 */
export const SHELF3D_PALETTE = SHELF_COLORS;

export const SHELF3D_DISPLAY_FONT =
  '"Zen Old Mincho", "Yu Mincho", "Hiragino Mincho ProN", serif';
export const SHELF3D_BODY_FONT =
  '"Zen Kaku Gothic New", "Hiragino Sans", "Noto Sans JP", sans-serif';

// ---------------------------------------------------------------------------
// colour helpers
// ---------------------------------------------------------------------------

function parseHex(hex: string): { r: number; g: number; b: number } {
  const raw = hex.replace("#", "").trim();
  const full =
    raw.length === 3
      ? raw
          .split("")
          .map((c) => c + c)
          .join("")
      : raw;
  const value = Number.parseInt(full.slice(0, 6), 16);
  if (!Number.isFinite(value)) return { r: 0, g: 0, b: 0 };
  return {
    r: (value >> 16) & 0xff,
    g: (value >> 8) & 0xff,
    b: value & 0xff,
  };
}

function clampChannel(value: number): number {
  return Math.max(0, Math.min(255, Math.round(value)));
}

/** `#rrggbb` + alpha → `rgba(...)`. */
export function withAlpha(hex: string, alpha: number): string {
  const { r, g, b } = parseHex(hex);
  const a = Math.max(0, Math.min(1, alpha));
  return `rgba(${r}, ${g}, ${b}, ${Math.round(a * 1000) / 1000})`;
}

/** Positive amount lightens toward white, negative darkens toward black. */
export function shade(hex: string, amount: number): string {
  const { r, g, b } = parseHex(hex);
  const target = amount >= 0 ? 255 : 0;
  const ratio = Math.min(1, Math.abs(amount));
  const mix = (channel: number) => clampChannel(channel + (target - channel) * ratio);
  return `rgb(${mix(r)}, ${mix(g)}, ${mix(b)})`;
}

// ---------------------------------------------------------------------------
// small drawing primitives
// ---------------------------------------------------------------------------

function roundRectPath(
  ctx: Ctx2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number
): void {
  const r = Math.max(0, Math.min(radius, Math.min(width, height) / 2));
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + width - r, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + r);
  ctx.lineTo(x + width, y + height - r);
  ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
  ctx.lineTo(x + r, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

/**
 * Draws text with manual letter spacing (`ctx.letterSpacing` is not available
 * everywhere and is not part of our narrow context type).
 */
function drawTrackedText(
  ctx: Ctx2D,
  text: string,
  x: number,
  y: number,
  spacing: number
): void {
  if (spacing <= 0) {
    ctx.fillText(text, x, y);
    return;
  }
  let pen = x;
  for (const char of Array.from(text)) {
    ctx.fillText(char, pen, y);
    pen += ctx.measureText(char).width + spacing;
  }
}

// ---------------------------------------------------------------------------
// motifs — deterministic, chosen by seed
// ---------------------------------------------------------------------------

type Motif = (
  ctx: Ctx2D,
  rng: () => number,
  size: CanvasSize,
  accent: string
) => void;

const motifArcs: Motif = (ctx, rng, { width, height }, accent) => {
  const cx = width * (0.18 + rng() * 0.2);
  const cy = height * (0.66 + rng() * 0.22);
  const rings = 4 + Math.floor(rng() * 3);
  ctx.lineCap = "round";
  for (let i = 0; i < rings; i += 1) {
    const radius = width * (0.16 + i * 0.11);
    ctx.globalAlpha = 0.16 + rng() * 0.14;
    ctx.strokeStyle = i % 2 === 0 ? accent : SHELF3D_PALETTE.gold;
    ctx.lineWidth = Math.max(1, width * (0.006 + rng() * 0.008));
    ctx.beginPath();
    ctx.arc(cx, cy, radius, Math.PI * 1.05, Math.PI * 2.05);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
};

const motifConcentricRects: Motif = (ctx, rng, { width, height }, accent) => {
  const count = 4 + Math.floor(rng() * 3);
  for (let i = 0; i < count; i += 1) {
    const inset = width * (0.1 + i * 0.058);
    ctx.globalAlpha = 0.1 + rng() * 0.12;
    ctx.strokeStyle = i % 3 === 0 ? accent : SHELF3D_PALETTE.leaf;
    ctx.lineWidth = Math.max(1, width * 0.005);
    roundRectPath(
      ctx,
      inset,
      height * 0.22 + inset * 0.5,
      width - inset * 2,
      height * 0.6 - inset,
      width * 0.05
    );
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
};

const motifDots: Motif = (ctx, rng, { width, height }, accent) => {
  const count = 26 + Math.floor(rng() * 22);
  for (let i = 0; i < count; i += 1) {
    const radius = width * (0.006 + rng() * 0.024);
    ctx.globalAlpha = 0.1 + rng() * 0.2;
    ctx.fillStyle = rng() > 0.6 ? SHELF3D_PALETTE.gold : accent;
    ctx.beginPath();
    ctx.arc(rng() * width, height * (0.2 + rng() * 0.75), radius, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
};

const motifHills: Motif = (ctx, rng, { width, height }, accent) => {
  const layers = 3;
  for (let i = 0; i < layers; i += 1) {
    const baseline = height * (0.72 + i * 0.07);
    const peak = baseline - height * (0.1 + rng() * 0.16);
    ctx.globalAlpha = 0.16 + i * 0.08;
    ctx.fillStyle = i === layers - 1 ? accent : SHELF3D_PALETTE.leaf;
    ctx.beginPath();
    ctx.moveTo(-width * 0.05, baseline);
    ctx.quadraticCurveTo(width * (0.2 + rng() * 0.2), peak, width * 0.55, baseline);
    ctx.quadraticCurveTo(
      width * (0.75 + rng() * 0.15),
      peak + height * 0.05,
      width * 1.05,
      baseline
    );
    ctx.lineTo(width * 1.05, height * 1.05);
    ctx.lineTo(-width * 0.05, height * 1.05);
    ctx.closePath();
    ctx.fill();
  }
  ctx.globalAlpha = 1;
};

const motifRibbon: Motif = (ctx, rng, { width, height }, accent) => {
  const bands = 2 + Math.floor(rng() * 2);
  for (let i = 0; i < bands; i += 1) {
    const y = height * (0.3 + i * 0.16 + rng() * 0.06);
    const thickness = height * (0.05 + rng() * 0.06);
    ctx.globalAlpha = 0.14 + rng() * 0.16;
    ctx.fillStyle = i % 2 === 0 ? accent : SHELF3D_PALETTE.accentSoft;
    ctx.beginPath();
    ctx.moveTo(-width * 0.05, y);
    ctx.quadraticCurveTo(width * 0.5, y - height * (0.06 + rng() * 0.06), width * 1.05, y);
    ctx.lineTo(width * 1.05, y + thickness);
    ctx.quadraticCurveTo(
      width * 0.5,
      y - height * 0.04 + thickness,
      -width * 0.05,
      y + thickness
    );
    ctx.closePath();
    ctx.fill();
  }
  ctx.globalAlpha = 1;
};

const motifGrid: Motif = (ctx, rng, { width, height }, accent) => {
  const columns = 4 + Math.floor(rng() * 4);
  const rows = 5 + Math.floor(rng() * 4);
  ctx.lineWidth = Math.max(1, width * 0.003);
  for (let c = 1; c < columns; c += 1) {
    ctx.globalAlpha = 0.08 + rng() * 0.1;
    ctx.strokeStyle = c % 2 === 0 ? accent : SHELF3D_PALETTE.ink3;
    const x = (width / columns) * c;
    ctx.beginPath();
    ctx.moveTo(x, height * 0.12);
    ctx.lineTo(x, height * 0.92);
    ctx.stroke();
  }
  for (let r = 1; r < rows; r += 1) {
    ctx.globalAlpha = 0.06 + rng() * 0.1;
    ctx.strokeStyle = SHELF3D_PALETTE.ink3;
    const y = height * 0.12 + ((height * 0.8) / rows) * r;
    ctx.beginPath();
    ctx.moveTo(width * 0.08, y);
    ctx.lineTo(width * 0.92, y);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
};

const MOTIFS: readonly Motif[] = [
  motifArcs,
  motifConcentricRects,
  motifDots,
  motifHills,
  motifRibbon,
  motifGrid,
];

function drawPaperBase(ctx: Ctx2D, { width, height }: CanvasSize): void {
  ctx.fillStyle = SHELF3D_PALETTE.paperCard;
  ctx.fillRect(0, 0, width, height);

  const gradient = ctx.createLinearGradient(0, 0, width * 0.35, height);
  gradient.addColorStop(0, withAlpha(SHELF3D_PALETTE.paper, 0.95));
  gradient.addColorStop(1, withAlpha(SHELF3D_PALETTE.paperDeep, 0.9));
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, width, height);
}

function drawPaperGrain(
  ctx: Ctx2D,
  rng: () => number,
  { width, height }: CanvasSize
): void {
  const specks = 220 + Math.floor(rng() * 120);
  for (let i = 0; i < specks; i += 1) {
    ctx.globalAlpha = 0.018 + rng() * 0.05;
    ctx.fillStyle = rng() > 0.55 ? SHELF3D_PALETTE.ink2 : "#ffffff";
    const size = 1 + Math.round(rng());
    ctx.fillRect(
      Math.round(rng() * width),
      Math.round(rng() * height),
      size,
      size
    );
  }
  ctx.globalAlpha = 1;
}

function drawInsetBorder(
  ctx: Ctx2D,
  { width, height }: CanvasSize,
  accent: string
): void {
  const inset = Math.max(4, width * 0.045);
  ctx.globalAlpha = 0.5;
  ctx.strokeStyle = withAlpha(accent, 0.55);
  ctx.lineWidth = Math.max(1, width * 0.004);
  ctx.strokeRect(inset, inset, width - inset * 2, height - inset * 2);

  const innerInset = inset + Math.max(2, width * 0.014);
  ctx.globalAlpha = 0.35;
  ctx.strokeStyle = withAlpha(SHELF3D_PALETTE.gold, 0.7);
  ctx.lineWidth = 1;
  ctx.strokeRect(
    innerInset,
    innerInset,
    width - innerInset * 2,
    height - innerInset * 2
  );
  ctx.globalAlpha = 1;
}

// ---------------------------------------------------------------------------
// public API
// ---------------------------------------------------------------------------

/**
 * Deterministic procedural cover, keyed off `input.id`. The same id always
 * produces the exact same artwork.
 */
export function drawProceduralCover(
  ctx: Ctx2D,
  input: CoverArtInput,
  size: CanvasSize
): void {
  const accent = input.accentColor ?? SHELF3D_PALETTE.accent;
  const rng = createRandom(input.id);

  ctx.save();
  drawPaperBase(ctx, size);

  const motif = MOTIFS[Math.floor(rng() * MOTIFS.length) % MOTIFS.length];
  ctx.save();
  motif(ctx, rng, size, accent);
  ctx.restore();

  drawPaperGrain(ctx, rng, size);
  drawInsetBorder(ctx, size, accent);
  ctx.restore();

  drawCoverTypography(ctx, input, size);
}

export interface CoverTypographyOptions {
  /**
   * Paint a legibility scrim first. Use when drawing on top of a photographic
   * AI-generated cover; the text switches to the light palette.
   */
  scrim?: boolean;
}

/** 絵の上の白い字が背景に溶けないよう、やわらかい影を落とす。 */
function setTextShadow(ctx: Ctx2D, width: number): void {
  ctx.shadowColor = withAlpha(SHELF3D_PALETTE.ink, 0.6);
  ctx.shadowBlur = Math.max(2, Math.round(width * 0.018));
  ctx.shadowOffsetY = Math.max(1, Math.round(width * 0.003));
}

function clearTextShadow(ctx: Ctx2D): void {
  ctx.shadowColor = "rgba(0, 0, 0, 0)";
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
}

/** 字間をあけた一行を、centerX を中心にして描く。 */
function drawTrackedTextCentered(
  ctx: Ctx2D,
  text: string,
  centerX: number,
  y: number,
  spacing: number
): void {
  const chars = Array.from(text);
  const total =
    chars.reduce((sum, char) => sum + ctx.measureText(char).width, 0) +
    spacing * Math.max(0, chars.length - 1);
  ctx.textAlign = "left";
  drawTrackedText(ctx, text, centerX - total / 2, y, spacing);
  ctx.textAlign = "center";
}

/**
 * 表紙の文字組み。本物の絵本の表紙にならって、
 *  - 題は上部の中央に大きく（文節で折り返し、行の長さをそろえる）
 *  - その下に短い飾り罫
 *  - 作者名は下部の中央、いちばん下に版元名（ブランド）を小さく
 * と置く。
 *
 * 3D 本棚は AI 生成の表紙の上にこれを重ねる（`{ scrim: true }`）。そのときは
 * 絵をそのまま見せ、題の載る上端と作者名の載る下端だけを薄く暗くする。
 * 絵が無い本は `drawProceduralCover` がこれを呼んで地紙の上に描く。
 */
export function drawCoverTypography(
  ctx: Ctx2D,
  input: CoverArtInput,
  size: CanvasSize,
  options?: CoverTypographyOptions
): void {
  const { width, height } = size;
  const accent = input.accentColor ?? SHELF3D_PALETTE.accent;
  const scrim = options?.scrim === true;
  const displayFont = input.displayFont ?? SHELF3D_DISPLAY_FONT;
  const bodyFont = input.bodyFont ?? SHELF3D_BODY_FONT;
  const padding = Math.round(width * 0.09);
  const contentWidth = Math.max(1, width - padding * 2);
  const centerX = width / 2;

  ctx.save();

  if (scrim) {
    const veil = ctx.createLinearGradient(0, 0, 0, height);
    veil.addColorStop(0, withAlpha(SHELF3D_PALETTE.ink, 0.58));
    veil.addColorStop(0.36, withAlpha(SHELF3D_PALETTE.ink, 0));
    veil.addColorStop(0.74, withAlpha(SHELF3D_PALETTE.ink, 0));
    veil.addColorStop(1, withAlpha(SHELF3D_PALETTE.ink, 0.56));
    ctx.fillStyle = veil;
    ctx.fillRect(0, 0, width, height);
  }

  const titleColor = scrim ? SHELF3D_PALETTE.paper : SHELF3D_PALETTE.ink;
  const metaColor = scrim
    ? withAlpha(SHELF3D_PALETTE.paper, 0.82)
    : SHELF3D_PALETTE.ink3;
  const authorColor = scrim
    ? withAlpha(SHELF3D_PALETTE.paper, 0.95)
    : SHELF3D_PALETTE.ink2;

  ctx.textAlign = "center";

  // --- title -------------------------------------------------------------
  const lineHeightRatio = 1.3;
  const titleSizes = [0.155, 0.13, 0.11, 0.094, 0.08, 0.068, 0.058, 0.05].map(
    (ratio) => Math.max(11, Math.round(width * ratio))
  );
  // 単語（文節）の途中で折り返さず、読める大きさのうちは行数を少なく、
  // 折り返すときは行の長さをそろえる（「プログラ／マーの夜」にしない）。
  const fitted = fitTitle(input.title, {
    maxWidth: contentWidth,
    maxHeight: height * 0.3,
    lineHeightRatio,
    sizes: titleSizes,
    maxLines: 3,
    comfortSize: Math.max(11, Math.round(width * 0.09)),
    measurerForSize: (fontSize) => {
      ctx.font = `700 ${fontSize}px ${displayFont}`;
      return createCanvasMeasurer(ctx);
    },
  });

  ctx.font = `700 ${fitted.size}px ${displayFont}`;
  ctx.fillStyle = titleColor;
  ctx.textBaseline = "middle";
  const lineHeight = fitted.size * lineHeightRatio;
  // 絵のある表紙は上端から。地紙の表紙は模様との釣り合いで少し下げる。
  const blockTop = scrim ? padding * 0.9 : height * 0.15;
  if (scrim) setTextShadow(ctx, width);
  fitted.lines.forEach((line, index) => {
    ctx.fillText(line, centerX, blockTop + lineHeight * (index + 0.5));
  });
  if (scrim) clearTextShadow(ctx);

  // --- ornament rule -----------------------------------------------------
  const ruleY = blockTop + lineHeight * fitted.lines.length + fitted.size * 0.35;
  const ruleWidth = Math.min(width * 0.12, contentWidth);
  ctx.fillStyle = scrim ? withAlpha(SHELF3D_PALETTE.paper, 0.75) : accent;
  ctx.fillRect(
    centerX - ruleWidth / 2,
    ruleY,
    ruleWidth,
    Math.max(2, Math.round(width * 0.005))
  );

  // --- brand (imprint) ---------------------------------------------------
  const brandSize = Math.max(9, Math.round(width * 0.03));
  const brandY = height - padding * 0.75;
  ctx.font = `500 ${brandSize}px ${bodyFont}`;
  ctx.fillStyle = metaColor;
  ctx.textBaseline = "alphabetic";
  drawTrackedTextCentered(ctx, input.brandLabel, centerX, brandY, brandSize * 0.24);

  // --- author ------------------------------------------------------------
  if (input.authorName) {
    const authorSize = Math.max(10, Math.round(width * 0.048));
    ctx.font = `500 ${authorSize}px ${bodyFont}`;
    ctx.fillStyle = authorColor;
    ctx.textBaseline = "alphabetic";
    const measurer: TextMeasurer = createCanvasMeasurer(ctx);
    const authorLine =
      wrapText(input.authorName, contentWidth, measurer, { maxLines: 1 })[0] ?? "";
    if (scrim) setTextShadow(ctx, width);
    ctx.fillText(authorLine, centerX, brandY - brandSize * 2.1);
    if (scrim) clearTextShadow(ctx);
  }

  ctx.restore();
}

/** 縦組みの結果を、centerX を軸に top から下へ描く。 */
function drawVerticalText(
  ctx: Ctx2D,
  layout: VerticalLayout,
  centerX: number,
  top: number
): void {
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  let y = top;
  for (const cell of layout.cells) {
    const middle = y + (cell.advance - layout.gap) / 2;
    if (cell.rotate) {
      ctx.save();
      ctx.translate(centerX, middle);
      ctx.rotate(Math.PI / 2);
      ctx.fillText(cell.text, 0, 0);
      ctx.restore();
    } else {
      ctx.fillText(cell.text, centerX + cell.dx, middle + cell.dy);
    }
    y += cell.advance;
  }
}

/**
 * 背表紙。和書の背と同じく、題を上から縦書きで、作者名を下に寄せて縦書きで
 * 置き、天地に金の罫を入れる。字は立てたまま積み、「ー」や括弧・英単語など
 * 縦組みで向きが変わるものだけ回す（`verticalText.ts`）。
 */
export function drawSpine(
  ctx: Ctx2D,
  input: CoverArtInput,
  size: CanvasSize
): void {
  const { width, height } = size;
  const accent = input.spineColor ?? input.accentColor ?? SHELF3D_PALETTE.accent;
  const displayFont = input.displayFont ?? SHELF3D_DISPLAY_FONT;
  const bodyFont = input.bodyFont ?? SHELF3D_BODY_FONT;

  // テクスチャは全冊同じ縦横比なので、面の縦横比に合わせて横に伸縮して描く。
  // 以降は仮想の幅 w で考える（w : height が実際の背表紙の比になる）。
  const stretch = input.spineAspect
    ? Math.min(2, Math.max(0.5, width / height / input.spineAspect))
    : 1;
  const w = width / stretch;

  ctx.save();
  ctx.scale(stretch, 1);

  const cloth = ctx.createLinearGradient(0, 0, w, 0);
  cloth.addColorStop(0, shade(accent, -0.32));
  cloth.addColorStop(0.38, accent);
  cloth.addColorStop(1, shade(accent, -0.2));
  ctx.fillStyle = cloth;
  ctx.fillRect(0, 0, w, height);

  // 天地の金の二本罫
  ctx.fillStyle = withAlpha(SHELF3D_PALETTE.gold, 0.85);
  const bandHeight = Math.max(1, Math.round(height * 0.0035));
  for (const y of [height * 0.04, height * 0.048, height * 0.952, height * 0.96]) {
    ctx.fillRect(w * 0.12, y - bandHeight / 2, w * 0.76, bandHeight);
  }

  const top = height * 0.075;
  const bottom = height * 0.925;
  const available = Math.max(1, bottom - top);
  const centerX = w / 2;
  const sizesFor = (ratios: readonly number[], min: number) =>
    ratios.map((ratio) => Math.max(min, Math.round(w * ratio)));

  const author = input.authorName
    ? fitVertical(input.authorName, {
        sizes: sizesFor([0.34, 0.3, 0.26, 0.22], 8),
        maxHeight: available * 0.36,
        tracking: 0.06,
        measurerForSize: (fontSize) => {
          ctx.font = `500 ${fontSize}px ${bodyFont}`;
          return createCanvasMeasurer(ctx);
        },
      })
    : null;
  const authorGap = author ? w * 0.6 : 0;

  const title = fitVertical(input.title, {
    sizes: sizesFor([0.6, 0.54, 0.48, 0.43, 0.38, 0.34], 9),
    maxHeight: Math.max(1, available - (author?.height ?? 0) - authorGap),
    tracking: 0.1,
    measurerForSize: (fontSize) => {
      ctx.font = `700 ${fontSize}px ${displayFont}`;
      return createCanvasMeasurer(ctx);
    },
  });

  ctx.font = `700 ${title.size}px ${displayFont}`;
  ctx.fillStyle = SHELF3D_PALETTE.paper;
  drawVerticalText(ctx, title, centerX, top);

  if (author) {
    ctx.font = `500 ${author.size}px ${bodyFont}`;
    ctx.fillStyle = withAlpha(SHELF3D_PALETTE.paper, 0.86);
    drawVerticalText(ctx, author, centerX, bottom - author.height);
  }

  ctx.restore();
}
