/**
 * Book page text texture for the 3D bookshelf.
 *
 * Self-contained: draws into the same narrow `Ctx2D` structural type used by
 * `coverCanvas`, so it is unit-testable with a plain recording stub and has no
 * three.js / react / next dependency.
 */

import {
  SHELF3D_PALETTE,
  withAlpha,
  type Ctx2D,
  type CanvasSize,
} from "./coverCanvas";
import { createCanvasMeasurer, fitFontSize } from "./textLayout";

export type { Ctx2D, CanvasSize };

export interface PageTextParams {
  text: string;
  pageNumber: number | null;
  size: CanvasSize;
  fontFamily: string;
}

/** Line-height ratio tuned for Japanese body copy. */
const LINE_HEIGHT_RATIO = 1.72;

/** Font-size ladder, expressed as a fraction of the page height. */
const SIZE_RATIOS = [0.062, 0.055, 0.048, 0.042, 0.037, 0.032, 0.028, 0.024, 0.02];

/**
 * Renders one page: paper background, generous margins, body text wrapped with
 * the CJK-aware wrapper at the largest size that fits, vertically centred as a
 * block, and a small page number at the foot.
 */
export function drawPageText(ctx: Ctx2D, params: PageTextParams): void {
  const { width, height } = params.size;

  ctx.save();

  // --- paper -------------------------------------------------------------
  ctx.fillStyle = SHELF3D_PALETTE.paperCard;
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = withAlpha(SHELF3D_PALETTE.paperDeep, 0.75);
  ctx.fillRect(0, 0, Math.max(1, width * 0.028), height);

  const marginX = width * 0.1;
  const marginY = height * 0.12;
  const footerBand = height * 0.06;
  const maxWidth = Math.max(1, width - marginX * 2);
  const maxHeight = Math.max(1, height - marginY * 2 - footerBand);

  // --- body text ---------------------------------------------------------
  const sizes = SIZE_RATIOS.map((ratio) => Math.max(10, Math.round(height * ratio)));
  const fitted = fitFontSize(params.text, {
    maxWidth,
    maxHeight,
    lineHeightRatio: LINE_HEIGHT_RATIO,
    sizes,
    measurerForSize: (fontSize) => {
      ctx.font = `400 ${fontSize}px ${params.fontFamily}`;
      return createCanvasMeasurer(ctx);
    },
  });

  ctx.font = `400 ${fitted.size}px ${params.fontFamily}`;
  ctx.fillStyle = SHELF3D_PALETTE.ink;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";

  const lineHeight = fitted.size * LINE_HEIGHT_RATIO;
  const blockHeight = lineHeight * fitted.lines.length;
  const top = marginY + Math.max(0, (maxHeight - blockHeight) / 2);
  fitted.lines.forEach((line, index) => {
    ctx.fillText(line, marginX, top + lineHeight * (index + 0.5));
  });

  // --- page number -------------------------------------------------------
  if (params.pageNumber != null) {
    const numberSize = Math.max(9, Math.round(height * 0.022));
    ctx.font = `400 ${numberSize}px ${params.fontFamily}`;
    ctx.fillStyle = SHELF3D_PALETTE.ink3;
    ctx.textAlign = "center";
    ctx.textBaseline = "alphabetic";
    ctx.fillText(String(params.pageNumber), width / 2, height - marginY * 0.45);
  }

  ctx.restore();
}
