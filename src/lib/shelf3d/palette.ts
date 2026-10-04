/**
 * 3D本棚の色。globals.css の :root と tailwind.config.mts の
 * warm-paper トークンをそのまま持ってきている。3Dだけ別の色体系に
 * すると、同じ画面に並ぶ DOM の UI と地続きに見えなくなる。
 */

import { createRandom } from "./seed";

export const SHELF_COLORS = {
  /** 背景・壁 */
  backdrop: "#f5efe3",
  wall: "#efe7d8",
  floor: "#e7dfd0",
  /** 棚板 */
  board: "#6f4e37",
  boardEdge: "#5a3f2c",
  /** 紙 */
  paper: "#faf7f2",
  paperCard: "#fdfaf3",
  paperDeep: "#f5efe3",
  pageBlock: "#efe6d4",
  /** 文字 */
  ink: "#1f1b16",
  ink2: "#4a4239",
  ink3: "#847a6e",
  accent: "#c0704f",
  accentDeep: "#a2552f",
  accentSoft: "#f4e4da",
  gold: "#c8a25f",
  leaf: "#5f9a78",
} as const;

/** 表紙の布地色。落ち着いた装丁に見える範囲だけを選ぶ。 */
export interface ClothPalette {
  /** 表紙・背表紙の布 */
  cloth: string;
  /** 箔押し・罫の色 */
  foil: string;
  /** 花布（背の上下にある紐） */
  headband: string;
}

const CLOTH_PALETTES: readonly ClothPalette[] = [
  { cloth: "#8f4a35", foil: "#f2e3cf", headband: "#c8a25f" },
  { cloth: "#3f5a55", foil: "#efe6d4", headband: "#c0704f" },
  { cloth: "#2f3f5c", foil: "#e9dfc9", headband: "#c8a25f" },
  { cloth: "#6d5a86", foil: "#f4ecdd", headband: "#e0c48b" },
  { cloth: "#7c6034", foil: "#f6eede", headband: "#9fb8a4" },
  { cloth: "#a2552f", foil: "#f7ecdc", headband: "#e8d6ae" },
  { cloth: "#40604a", foil: "#f1e9d6", headband: "#d9b878" },
  { cloth: "#8c3f4a", foil: "#f4e7d5", headband: "#dcc494" },
  { cloth: "#4a4239", foil: "#e7dcc4", headband: "#b98f5a" },
  { cloth: "#5f7f8c", foil: "#f2ead9", headband: "#d8bd8a" },
] as const;

/** 絵本ごとの装丁色。id から決まるので毎回同じ本が同じ色になる。 */
export function clothPaletteFor(id: string): ClothPalette {
  const index = Math.floor(createRandom(`${id}:cloth`)() * CLOTH_PALETTES.length);
  return CLOTH_PALETTES[Math.min(index, CLOTH_PALETTES.length - 1)];
}
