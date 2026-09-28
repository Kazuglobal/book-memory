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

/**
 * Draws the brand label, the wrapped title and the author line.
 *
 * This is the function the 3D shelf calls to overlay a title on a generated
 * cover image (`{ scrim: true }`), and the one `drawProceduralCover` calls for
 * the fallback artwork.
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
  const padding = Math.round(width * 0.11);
  const contentWidth = Math.max(1, width - padding * 2);

  ctx.save();

  if (scrim) {
    const veil = ctx.createLinearGradient(0, 0, 0, height);
    veil.addColorStop(0, withAlpha(SHELF3D_PALETTE.ink, 0.66));
    veil.addColorStop(0.42, withAlpha(SHELF3D_PALETTE.ink, 0.34));
    veil.addColorStop(0.68, withAlpha(SHELF3D_PALETTE.ink, 0.18));
    veil.addColorStop(1, withAlpha(SHELF3D_PALETTE.ink, 0.62));
    ctx.fillStyle = veil;
    ctx.fillRect(0, 0, width, height);
  }

  const titleColor = scrim ? SHELF3D_PALETTE.paper : SHELF3D_PALETTE.ink;
  const metaColor = scrim
    ? withAlpha(SHELF3D_PALETTE.paper, 0.8)
    : SHELF3D_PALETTE.ink3;
  const authorColor = scrim
    ? withAlpha(SHELF3D_PALETTE.paper, 0.92)
    : SHELF3D_PALETTE.ink2;

  ctx.textAlign = "left";

  // --- brand label -------------------------------------------------------
  const brandSize = Math.max(9, Math.round(width * 0.03));
  ctx.font = `500 ${brandSize}px ${bodyFont}`;
  ctx.fillStyle = metaColor;
  ctx.textBaseline = "alphabetic";
  drawTrackedText(
    ctx,
    input.brandLabel,
    padding,
    padding + brandSize,
    brandSize * 0.24
  );

  // --- title -------------------------------------------------------------
  const lineHeightRatio = 1.34;
  const titleSizes = [0.155, 0.13, 0.11, 0.094, 0.08, 0.068, 0.058, 0.05].map(
    (ratio) => Math.max(11, Math.round(width * ratio))
  );
  // 単語（文節）の途中で折り返さず、読める大きさのうちは行数を少なく、
  // 折り返すときは行の長さをそろえる（「プログラ／マーの夜」にしない）。
  const fitted = fitTitle(input.title, {
    maxWidth: contentWidth,
    maxHeight: height * 0.44,
    lineHeightRatio,
    sizes: titleSizes,
    maxLines: 4,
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
  // 写真の表紙では、題を上の暗い帯（ブランド名のすぐ下）に置いて絵の人物に
  // かぶせない。自動生成の表紙は模様との釣り合いで従来どおり 3 割の位置。
  const blockTop = scrim ? padding + brandSize + Math.round(width * 0.05) : height * 0.3;
  fitted.lines.forEach((line, index) => {
    ctx.fillText(line, padding, blockTop + lineHeight * (index + 0.5));
  });

  // --- accent rule -------------------------------------------------------
  const ruleY = blockTop + lineHeight * fitted.lines.length + fitted.size * 0.5;
  ctx.fillStyle = accent;
  ctx.fillRect(
    padding,
    ruleY,
    Math.min(width * 0.22, contentWidth),
    Math.max(2, Math.round(width * 0.006))
  );

  // --- author ------------------------------------------------------------
  if (input.authorName) {
    const authorSize = Math.max(10, Math.round(width * 0.042));
    ctx.font = `400 ${authorSize}px ${bodyFont}`;
    ctx.fillStyle = authorColor;
    ctx.textBaseline = "alphabetic";
    const measurer: TextMeasurer = createCanvasMeasurer(ctx);
    const authorLine =
      wrapText(input.authorName, contentWidth, measurer, { maxLines: 1 })[0] ?? "";
    ctx.fillText(authorLine, padding, height - padding);
  }

  ctx.restore();
}

/**
 * Vertical spine artwork: a cloth-coloured band, a rule down one edge, and the
 * title running bottom-to-top (rotated -90°), truncated with an ellipsis.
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

  ctx.save();

  const cloth = ctx.createLinearGradient(0, 0, width, 0);
  cloth.addColorStop(0, shade(accent, -0.32));
  cloth.addColorStop(0.38, accent);
  cloth.addColorStop(1, shade(accent, -0.2));
  ctx.fillStyle = cloth;
  ctx.fillRect(0, 0, width, height);

  // accent rule down one edge + head/tail bands
  const ruleWidth = Math.max(1, width * 0.05);
  ctx.fillStyle = withAlpha(SHELF3D_PALETTE.gold, 0.85);
  ctx.fillRect(width - ruleWidth * 2.4, 0, ruleWidth, height);
  const bandHeight = Math.max(1, Math.round(height * 0.004));
  ctx.fillRect(width * 0.18, height * 0.055, width * 0.64, bandHeight);
  ctx.fillRect(width * 0.18, height * 0.945, width * 0.64, bandHeight);

  const paddingY = height * 0.1;
  const available = Math.max(1, height - paddingY * 2);

  ctx.translate(width * 0.44, height - paddingY);
  ctx.rotate(-Math.PI / 2);
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";

  const titleSize = Math.max(9, Math.round(width * 0.42));
  ctx.font = `700 ${titleSize}px ${displayFont}`;
  ctx.fillStyle = SHELF3D_PALETTE.paper;
  const titleLine =
    wrapText(input.title, available * 0.72, createCanvasMeasurer(ctx), {
      maxLines: 1,
    })[0] ?? "";
  ctx.fillText(titleLine, 0, 0);
  const titleWidth = ctx.measureText(titleLine).width;

  if (input.authorName) {
    const authorSize = Math.max(8, Math.round(width * 0.26));
    ctx.font = `400 ${authorSize}px ${bodyFont}`;
    ctx.fillStyle = withAlpha(SHELF3D_PALETTE.paper, 0.86);
    const gap = titleSize * 0.9;
    const remaining = available - titleWidth - gap;
    if (remaining > authorSize) {
      const authorLine =
        wrapText(input.authorName, remaining, createCanvasMeasurer(ctx), {
          maxLines: 1,
        })[0] ?? "";
      ctx.fillText(authorLine, titleWidth + gap, 0);
    }
  }

  ctx.restore();
}
