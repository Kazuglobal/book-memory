/**
 * 3D本棚のレイアウト計算（three.js 非依存の純関数）。
 *
 * 単位系: 1 unit ≒ 15cm。実寸に近い比率にしておくと、ライティングと
 * カメラの画角をいじったときに破綻しにくい。
 *
 * three を import しないのは意図的で、Node 環境の vitest から
 * 「どの本も重ならない」ことを検証できるようにするため。
 */

import { createRandom } from "./seed";

/** 本が立っている面の y。棚板の上面より少し浮かせて影のにじみを避ける。 */
export const SHELF_TOP = 0.34;
/** 棚板の厚み。 */
export const SHELF_BOARD_HEIGHT = 0.22;
/** 隣り合う本のすき間。 */
export const BOOK_GAP = 0.045;
/** 棚に収まっているときの z（奥）。 */
export const SHELVED_Z = -0.6;
/** 正面に引き出して表紙を見せているときの z（手前）。 */
export const PRESENTED_Z = 0.42;
/** 背表紙が正面を向く向き（棚に収まっている状態）。 */
export const SHELVED_YAW = Math.PI / 2;
/** 表紙が正面を向く向き。 */
export const PRESENTED_YAW = 0;
/** 引き出した本のスケール。 */
export const PRESENTED_SCALE = 1.03;
/** さらに手前に寄せて読む直前のスケール。 */
export const FOCUS_SCALE = 1.08;
/** 衝突判定の安全マージン。 */
export const COLLISION_MARGIN = 0.035;

/** 本1冊の寸法。width は「棚に収めたときの奥行き」＝表紙の横幅。 */
export interface BookDimensions {
  /** 表紙の横幅（棚に差すと奥行きになる）。 */
  width: number;
  /** 背の高さ。 */
  height: number;
  /** 厚み（棚に差すと横幅になる）。 */
  thickness: number;
}

/**
 * 背表紙の文字を貼る面の大きさ（BookMesh の spinePlane）。背表紙のテクスチャは
 * 全冊同じ解像度なので、字を正方形に見せるにはこの縦横比で描き分ける必要がある。
 */
export function spinePlaneSize({ height, thickness }: Pick<BookDimensions, "height" | "thickness">): {
  width: number;
  height: number;
} {
  return { width: thickness - 0.014, height: height - 0.04 };
}

export interface ShelfSlot extends BookDimensions {
  id: string;
  index: number;
  /** 棚上での中心 x。 */
  x: number;
}

export interface ShelfLayout {
  slots: ShelfSlot[];
  /** 棚板の全長。両端に余白を足して「どこまでも続く棚」に見せる。 */
  boardWidth: number;
  /** 棚板の中心 x。 */
  boardCenterX: number;
  /** 回転してよい z。ここまで引き出せば、回しても隣の本に当たらない。 */
  rotationLaneZ: number;
}

const MIN_HEIGHT = 1.9;
const MAX_HEIGHT = 2.16;
const MIN_THICKNESS = 0.17;
const MAX_THICKNESS = 0.29;
const BASE_WIDTH = 1.3;
/** 棚板を本の並びより左右に伸ばす量。 */
const BOARD_OVERHANG = 4;

/**
 * 絵本1冊の寸法を id から決定的に導く。
 *
 * pageCount を渡せば厚みに反映する（ページが多い本は厚い、という
 * 素朴な期待に合わせる）。渡さない場合は id のハッシュだけで決める。
 */
export function bookDimensions(
  id: string,
  index: number,
  pageCount?: number
): BookDimensions {
  const random = createRandom(`${id}:dimensions`);
  const height = MIN_HEIGHT + random() * (MAX_HEIGHT - MIN_HEIGHT);

  const jitter = random();
  const thickness =
    pageCount && pageCount > 0
      ? clamp(
          MIN_THICKNESS + (pageCount / 30) * (MAX_THICKNESS - MIN_THICKNESS) + (jitter - 0.5) * 0.02,
          MIN_THICKNESS,
          MAX_THICKNESS
        )
      : MIN_THICKNESS + jitter * (MAX_THICKNESS - MIN_THICKNESS);

  // 表紙の幅は本ごとにごくわずかだけずらす。全部揃っていると
  // 棚の手前の面が定規で引いたようになって嘘っぽくなる。
  const width = BASE_WIDTH + ((index % 5) - 2) * 0.016;

  return { width, height, thickness };
}

export interface ShelfLayoutInput {
  id: string;
  pageCount?: number;
}

/** 本の配列から棚全体のレイアウトを組む。 */
export function computeShelfLayout(books: readonly ShelfLayoutInput[]): ShelfLayout {
  const slots: ShelfSlot[] = [];
  let cursor = 0;

  books.forEach((book, index) => {
    const dimensions = bookDimensions(book.id, index, book.pageCount);
    cursor += dimensions.thickness * 0.5;
    slots.push({ id: book.id, index, x: cursor, ...dimensions });
    cursor += dimensions.thickness * 0.5 + BOOK_GAP;
  });

  const run = Math.max(0, cursor - BOOK_GAP);
  const boardWidth = run + BOARD_OVERHANG * 2;

  return {
    slots,
    boardWidth,
    boardCenterX: run * 0.5,
    rotationLaneZ: computeRotationLaneZ(slots),
  };
}

/**
 * 「ここまで引き出してから回せば絶対に隣を巻き込まない」z を求める。
 *
 * 棚に収まっている本は z 方向に width だけ場所をとる。回転中の本は
 * 中心から hypot(width, thickness)/2 の円に収まるので、その2つが
 * 触れない位置を逆算する。定数で決め打ちにせず導出しているのは、
 * 本の寸法レンジを変えたときに自動で追従させるため。
 */
export function computeRotationLaneZ(slots: readonly BookDimensions[]): number {
  if (slots.length === 0) {
    return PRESENTED_Z;
  }

  let maxShelvedHalfDepth = 0;
  let maxRotationRadius = 0;

  for (const slot of slots) {
    maxShelvedHalfDepth = Math.max(maxShelvedHalfDepth, slot.width * 0.5);
    maxRotationRadius = Math.max(
      maxRotationRadius,
      Math.hypot(slot.width, slot.thickness) * 0.5 * FOCUS_SCALE
    );
  }

  return Math.max(
    PRESENTED_Z + COLLISION_MARGIN,
    SHELVED_Z + maxShelvedHalfDepth + maxRotationRadius + COLLISION_MARGIN
  );
}

/**
 * 小数のインデックスに対応する x を返す。本の厚みが揃っていないので
 * 「インデックス空間」と「ワールド空間」は線形ではなく、隣り合う
 * スロットの間を補間する必要がある。
 */
export function xAtIndex(slots: readonly ShelfSlot[], index: number): number {
  if (slots.length === 0) {
    return 0;
  }
  const clamped = clamp(index, 0, slots.length - 1);
  const lower = Math.floor(clamped);
  const upper = Math.min(slots.length - 1, lower + 1);
  if (lower === upper) {
    return slots[lower].x;
  }
  const t = clamped - lower;
  return slots[lower].x + (slots[upper].x - slots[lower].x) * t;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
