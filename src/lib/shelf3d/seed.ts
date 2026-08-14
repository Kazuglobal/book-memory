/**
 * 3D本棚で使う決定的な擬似乱数。
 *
 * 本の厚み・高さ・背表紙の色といった「見た目のゆらぎ」は、同じ絵本なら
 * 何度開いても同じでなければならない（棚に並ぶ位置が毎回変わると
 * 「自分の本はここ」という記憶が壊れる）。そのため Math.random は使わず、
 * book.id から導いた種で必ず同じ値を返す。
 */

/** FNV-1a で文字列を 32bit 整数へ畳み込む。 */
export function hashSeed(value: string): number {
  let state = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    state ^= value.charCodeAt(i);
    state = Math.imul(state, 16777619);
  }
  return state >>> 0;
}

/** mulberry32。0以上1未満を返す関数を作る。 */
export function createRandom(seed: string | number): () => number {
  let state = (typeof seed === "string" ? hashSeed(seed) : seed >>> 0) || 1;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

