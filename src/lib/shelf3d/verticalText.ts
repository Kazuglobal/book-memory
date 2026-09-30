/**
 * 縦書き（背表紙）の組版。three / DOM には依存しない純関数。
 *
 * 本物の背表紙と同じく、字は立てたまま上から下へ積む。ただし縦組みで向きが
 * 変わる字は 90° 回して置く:
 *  - 長音・ダッシュ・波線・三点リーダ・括弧類（「ー」を横棒のまま積むと誤読になる）
 *  - 3 文字以上の半角英数字の並び（英単語は寝かせて組むのが和書の作法）
 * 1〜2 桁の半角数字は縦中横（1 マスに横並び）、句読点と小書きの仮名は
 * マスの右上へ寄せる。
 */

import type { TextMeasurer } from "./textLayout";

export interface VerticalCell {
  text: string;
  /** true のときは時計回りに 90° 回して描く。 */
  rotate: boolean;
  /** マスの中心からのずらし（px）。句読点・小書き仮名を右上へ寄せる。 */
  dx: number;
  dy: number;
  /** このマスが縦に占める長さ（px、字間を含む）。 */
  advance: number;
}

export interface VerticalLayout {
  size: number;
  cells: VerticalCell[];
  /** 字間を除いた全体の長さ（px）。 */
  height: number;
  /** マスとマスの間の字間（px）。advance に含まれている。 */
  gap: number;
  truncated: boolean;
}

/** 縦組みでは 90° 回す字。 */
const ROTATED = new Set(
  Array.from("ー－―‐‑–—-~〜～…‥（）()「」『』【】〔〕［］[]｛｝{}〈〉《》＜＞<>＝=：:；;｜|")
);
/** マスの右上に置く句読点。 */
const TOP_RIGHT_PUNCTUATION = new Set(Array.from("、。，．,."));
/** 少し右上に寄せる小書きの仮名。 */
const SMALL_KANA = new Set(Array.from("ぁぃぅぇぉっゃゅょゎゕゖァィゥェォッャュョヮヵヶ"));

const HALF_WIDTH_RUN = /^[\x21-\x7e](?:[\x20-\x7e]*[\x21-\x7e])?/;
const SHORT_NUMBER = /^[0-9]{1,2}$/;
const ELLIPSIS = "…";

interface Token {
  text: string;
  kind: "upright" | "rotated" | "tateChuYoko";
}

/** 文字列を縦組みのマス（トークン）に分ける。 */
export function verticalTokens(text: string): Token[] {
  const tokens: Token[] = [];
  let rest = text.trim();
  while (rest.length > 0) {
    const run = HALF_WIDTH_RUN.exec(rest)?.[0];
    if (run) {
      if (SHORT_NUMBER.test(run) || run === "!?" || run === "!!") {
        tokens.push({ text: run, kind: "tateChuYoko" });
      } else if (Array.from(run).length >= 3 || /[A-Za-z]{2}/.test(run)) {
        tokens.push({ text: run, kind: "rotated" });
      } else {
        for (const char of Array.from(run)) {
          tokens.push({ text: char, kind: ROTATED.has(char) ? "rotated" : "upright" });
        }
      }
      rest = rest.slice(run.length);
      continue;
    }
    const char = Array.from(rest)[0];
    tokens.push({ text: char, kind: ROTATED.has(char) ? "rotated" : "upright" });
    rest = rest.slice(char.length);
  }
  return tokens;
}

function toCell(token: Token, size: number, measurer: TextMeasurer, tracking: number): VerticalCell {
  const gap = size * tracking;
  if (token.kind === "rotated") {
    // 回した字（語）の縦の長さは、横に組んだときの幅。1 字の記号は 1 マスを取る。
    const measured = measurer.measureWidth(token.text);
    const length = Array.from(token.text).length === 1 ? Math.max(size, measured) : measured;
    return { text: token.text, rotate: true, dx: 0, dy: 0, advance: length + gap };
  }
  if (token.text === " ") {
    // 半角の空白（名前の姓と名の間など）は半マス。
    return { text: token.text, rotate: false, dx: 0, dy: 0, advance: size * 0.5 + gap };
  }
  if (TOP_RIGHT_PUNCTUATION.has(token.text)) {
    return { text: token.text, rotate: false, dx: size * 0.55, dy: -size * 0.55, advance: size + gap };
  }
  if (SMALL_KANA.has(token.text)) {
    return { text: token.text, rotate: false, dx: size * 0.1, dy: -size * 0.1, advance: size + gap };
  }
  return { text: token.text, rotate: false, dx: 0, dy: 0, advance: size + gap };
}

function totalHeight(cells: readonly VerticalCell[], size: number, tracking: number): number {
  if (cells.length === 0) return 0;
  return cells.reduce((sum, cell) => sum + cell.advance, 0) - size * tracking;
}

export interface FitVerticalOptions {
  /** 大きい順の字の大きさの候補（px）。 */
  sizes: readonly number[];
  maxHeight: number;
  /** 字間（字の大きさに対する比）。 */
  tracking?: number;
  measurerForSize: (size: number) => TextMeasurer;
}

/**
 * 収まるいちばん大きい字で縦に組む。最小の大きさでも収まらないときは、
 * 末尾を削って三点リーダ（縦組みなので回して置く）で終える。
 */
export function fitVertical(text: string, options: FitVerticalOptions): VerticalLayout {
  const { sizes, maxHeight, measurerForSize } = options;
  const tracking = options.tracking ?? 0;
  const tokens = verticalTokens(text);

  for (const size of sizes) {
    const measurer = measurerForSize(size);
    const cells = tokens.map((token) => toCell(token, size, measurer, tracking));
    const height = totalHeight(cells, size, tracking);
    if (height <= maxHeight) {
      return { size, cells, height, gap: size * tracking, truncated: false };
    }
  }

  const size = sizes[sizes.length - 1] ?? 10;
  const measurer = measurerForSize(size);
  const ellipsis = toCell({ text: ELLIPSIS, kind: "rotated" }, size, measurer, tracking);
  const cells: VerticalCell[] = [];
  for (const token of tokens) {
    const cell = toCell(token, size, measurer, tracking);
    if (totalHeight([...cells, cell, ellipsis], size, tracking) > maxHeight) break;
    cells.push(cell);
  }
  const withEllipsis = [...cells, ellipsis];
  return {
    size,
    cells: withEllipsis,
    height: totalHeight(withEllipsis, size, tracking),
    gap: size * tracking,
    truncated: true,
  };
}
