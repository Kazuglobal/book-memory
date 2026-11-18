/**
 * 曲面の本棚（/shelf/[shareUuid]）の配置計算。DOM にも React にも触れない純関数だけを置く。
 *
 * 本は浅いお椀のように曲がった棚に並ぶ。中央の1冊だけが 90° 回って表紙を見せ、
 * 左右の背表紙は奥へ行くほど小さく・暗く・低く・密になる。
 *
 * 考え方: 棚に沿った長さ u（px）を先に決め、u から「画面上でどれだけ縮んで見えるか」
 * scl(u) を決める。その縮み方になる奥行き z を CSS の perspective から逆算して置く。
 * 画面上の x は scl の積分なので、遠い本ほど詰まって見える。
 */

/** CSS の perspective（px）。ステージの perspective と必ず同じ値にする。 */
export const ARC_PERSPECTIVE = 1400;
/** 背表紙の幅 / 本の高さ。縦書きの題名が読める太さ。 */
const SPINE_RATIO = 142 / 840;
/** 表紙の幅 / 本の高さ。絵本の表紙（CoverFace の aspect 3/4.2）と同じ。 */
const COVER_RATIO = 3 / 4.2;
const GAP_RATIO = 0.035;
/** 奥行きの落ち方（大きいほどゆるやか）。 */
const FALLOFF_DESKTOP = 1.3;
const FALLOFF_COMPACT = 1.05;
const FALLOFF_EXPONENT = 1.6;
/** これより外（棚に沿った長さ / falloff）の本は描かない。 */
const VISIBLE_LIMIT = 1.95;
/** 背表紙が中央へ向く最大の角度（度）。 */
const SPINE_TURN = 26;
/** 画面上の x を積分しておく刻み（px）。 */
const TABLE_STEP = 2;
/** 引きずったまま両端を越えてよい量（冊）。離すと戻る。 */
export const DRAG_OVERSHOOT = 0.4;

/**
 * 本の並びの両側に置く、題名のない本の数。弧の端まで棚を埋めるのに足りる数
 * （テストで「この位置はもう描かれない」ことを確かめている）。
 */
export const ARC_FILLER_SLOTS = 12;

export interface ArcMetrics {
  /** 本の高さ（px） */
  height: number;
  /** 背表紙の幅 */
  spine: number;
  /** 表紙の幅（棚では奥行きになる） */
  cover: number;
  gap: number;
  /** 奥行きの落ち方 U */
  falloff: number;
  perspective: number;
}

export function arcMetrics(height: number, compact: boolean): ArcMetrics {
  return {
    height,
    spine: height * SPINE_RATIO,
    cover: height * COVER_RATIO,
    gap: height * GAP_RATIO,
    falloff: height * (compact ? FALLOFF_COMPACT : FALLOFF_DESKTOP),
    perspective: ARC_PERSPECTIVE,
  };
}

export function smoothstep(t: number): number {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
}

/**
 * 開いた表紙が両隣を押し広げる量の配分。|r| < 1 で 0 → ±0.5 へ
 * 傾きゼロのまま滑らかにつながる。
 */
export function blend(r: number): number {
  if (Math.abs(r) >= 1) {
    return Math.sign(r) * 0.5;
  }
  return (r + Math.sin(Math.PI * r) / Math.PI) / 2;
}

/** 中央から r 冊ぶん離れた本の、棚に沿った位置（px）。 */
export function arcLength(r: number, m: ArcMetrics): number {
  return r * (m.spine + m.gap) + (m.cover - m.spine + 1.4 * m.gap) * blend(r);
}

/** 棚に沿った位置 u にある本が、画面上で何倍に見えるか。 */
export function screenScale(u: number, falloff: number): number {
  return 1 / (1 + Math.pow(Math.abs(u) / falloff, FALLOFF_EXPONENT));
}

export interface ScreenTable {
  values: Float64Array;
  step: number;
}

/** scl を 0..3U で積分した表。screenX はこれを引くだけにする（毎フレーム積分しない）。 */
export function buildScreenTable(falloff: number): ScreenTable {
  const count = Math.ceil((falloff * 3) / TABLE_STEP) + 1;
  const values = new Float64Array(count);
  for (let i = 1; i < count; i += 1) {
    values[i] = values[i - 1] + TABLE_STEP * screenScale((i - 0.5) * TABLE_STEP, falloff);
  }
  return { values, step: TABLE_STEP };
}

/** 棚に沿った位置 u の本の、画面中央からの横位置（px）。 */
export function screenX(u: number, table: ScreenTable): number {
  const { values, step } = table;
  const position = Math.abs(u) / step;
  const last = values.length - 1;
  let x: number;
  if (position >= last) {
    // 表の外は最後の傾きで伸ばす。極端に横長の画面でも NaN にしない。
    const slope = values[last] - values[last - 1];
    x = values[last] + (position - last) * slope;
  } else {
    const i = Math.floor(position);
    const f = position - i;
    x = values[i] + (values[i + 1] - values[i]) * f;
  }
  return Math.sign(u) * x;
}

export interface TapePoseOptions {
  /** ホバーで持ち上げる量 0..1 */
  lift?: number;
  /** 開いた表紙の傾き（度） */
  tiltX?: number;
  tiltY?: number;
}

export interface TapePose {
  visible: boolean;
  x: number;
  y: number;
  z: number;
  rotateX: number;
  rotateY: number;
  zIndex: number;
  /** 背表紙を暗くする量 0..1 */
  spineShade: number;
  /** 表紙を暗くする量 0..1 */
  coverShade: number;
  /** 0 = 背表紙を向けている、1 = 表紙を正面に向けている */
  openness: number;
}

const HIDDEN_POSE: TapePose = {
  visible: false,
  x: 0,
  y: 0,
  z: 0,
  rotateX: 0,
  rotateY: 0,
  zIndex: 0,
  spineShade: 0,
  coverShade: 0,
  openness: 0,
};

/** 中央から r 冊離れた本の置き方。 */
export function tapePose(
  r: number,
  m: ArcMetrics,
  table: ScreenTable,
  { lift = 0, tiltX = 0, tiltY = 0 }: TapePoseOptions = {}
): TapePose {
  const openness = smoothstep(Math.max(0, 1 - Math.abs(r)));
  const u = arcLength(r, m);
  if (Math.abs(u) > m.falloff * VISIBLE_LIMIT) {
    return HIDDEN_POSE;
  }
  const scale = screenScale(u, m.falloff);
  const k = 1 / scale;
  // この z に置くと、perspective の投影でちょうど scale 倍に見える。
  const z = m.perspective * (1 - k) + openness * m.height * 0.1;
  const x = screenX(u, table) * k;
  // 遠い本は少し沈めて、棚がお椀状に曲がって見えるようにする。
  const y =
    (m.height * 0.5 * (1 - scale) * 0.42 + openness * m.height * 0.012 - lift * m.height * 0.05) * k;
  const rotateY =
    Math.sign(u) * Math.min(1, Math.abs(u) / m.falloff) * SPINE_TURN * (1 - openness) -
    90 * openness +
    tiltY * openness;

  return {
    visible: true,
    x,
    y,
    z,
    rotateX: tiltX * openness,
    rotateY,
    zIndex: Math.round(3000 + z),
    spineShade: Math.min(0.6, openness * 0.55 + (1 - scale) * 0.32),
    coverShade: (1 - openness) * 0.82,
    openness,
  };
}

/** 位置 s を目標 T へ寄せる1フレーム。dt は秒。 */
export function springStep(s: number, target: number, dt: number, dragging: boolean): number {
  const capped = Math.min(dt, 0.05);
  const stiffness = dragging ? 18 : 5.2;
  return s + (target - s) * (1 - Math.exp(-stiffness * capped));
}

/** 目標を棚の本の範囲に収める。overshoot は引きずっている間だけ使う。 */
export function clampTarget(target: number, count: number, overshoot = 0): number {
  const last = Math.max(0, count - 1);
  // -0 を返さない（0 冊目と見分けがつかなくなる比較がある）。
  const lower = overshoot > 0 ? -overshoot : 0;
  return Math.min(last + overshoot, Math.max(lower, target));
}

/** 目盛りの上の位置（0..1）。 */
export function rulerFraction(s: number, count: number): number {
  if (count <= 1) {
    return 0;
  }
  return Math.min(1, Math.max(0, s / (count - 1)));
}

/** 目盛りの位置（0..1）にいちばん近い本。 */
export function nearestIndexOnRuler(fraction: number, count: number): number {
  if (count <= 1) {
    return 0;
  }
  const clamped = Math.min(1, Math.max(0, fraction));
  return Math.round(clamped * (count - 1));
}

/** ポインタが正面を向いた表紙の上にあるか。 */
export function isOnCover(
  pointer: { x: number; y: number },
  centre: { x: number; y: number },
  m: ArcMetrics
): boolean {
  return (
    Math.abs(pointer.x - centre.x) < m.cover * 0.55 && Math.abs(pointer.y - centre.y) < m.height * 0.55
  );
}
