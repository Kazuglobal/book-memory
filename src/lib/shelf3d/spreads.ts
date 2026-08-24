/**
 * 見開きの割り当て。three.js に触れない純粋な計算だけを置く。
 *
 * これを OpenBook.tsx に置いていると、HUD 側（Shelf3DExperience）が
 * 値として import した瞬間に OpenBook ごと同じチャンクへ引き込まれ、
 * next/dynamic(ssr:false) による three.js の遅延読み込みが無効になる。
 * 型だけの import と違って値の import はコード分割の境界を壊す。
 */

/**
 * 最後の見開きの番号（0始まり）。見開き s は左に 2s-1、右に 2s ページを置く。
 *
 * ceil ではなく floor なのが要点。ページ数が奇数の絵本（カスタムプランは
 * 13〜30ページなので普通に起きる）で ceil にすると、左右とも存在しない
 * ページを指す真っ白な見開きが最後に1つ増えてしまう。
 */
export function spreadCount(pageCount: number): number {
  return Math.floor(Math.max(0, pageCount) / 2);
}

/** 見開き s の左右に置くページ番号。範囲外なら null（表紙裏・裏表紙裏）。 */
export function pageIndexFor(spread: number, side: "left" | "right"): number {
  return side === "left" ? spread * 2 - 1 : spread * 2;
}
