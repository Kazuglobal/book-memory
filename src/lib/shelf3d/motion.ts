/**
 * 3D本棚のモーション（three.js 非依存の純関数）。
 *
 * 設計の核は「並進と回転を同時にやらない」こと。棚に差さった本を
 * その場で回すと必ず隣の本を貫通するので、
 *   引く → 回す → 差す ／ 引く → 回す → 見せる
 * という順番を守る。各フェーズは1つの自由度しか動かさない。
 */

import {
  FOCUS_SCALE,
  PRESENTED_SCALE,
  PRESENTED_YAW,
  PRESENTED_Z,
  SHELVED_YAW,
  SHELVED_Z,
  clamp,
} from "./layout";

export type BrowsePhase =
  | "idle"
  /** 表に出ていた本を回転レーンまで引く。 */
  | "retire"
  /** 回転レーン上で背表紙側へ回す。 */
  | "turn-out"
  /** 棚の位置まで押し戻す。 */
  | "stow"
  /** 次の本を回転レーンまで引き出す。 */
  | "draw"
  /** 回転レーン上で表紙側へ回す。 */
  | "turn-in"
  /** 見せる位置に収める。 */
  | "present";

export type ActiveBrowsePhase = Exclude<BrowsePhase, "idle">;

export const BROWSE_PHASE_ORDER: readonly ActiveBrowsePhase[] = [
  "retire",
  "turn-out",
  "stow",
  "draw",
  "turn-in",
  "present",
];

/** 各フェーズの尺（秒）。合計 0.70 秒。 */
export const BROWSE_PHASE_DURATION: Record<ActiveBrowsePhase, number> = {
  retire: 0.1,
  "turn-out": 0.13,
  stow: 0.12,
  draw: 0.12,
  "turn-in": 0.13,
  present: 0.1,
};

/** 引き寄せ（読む直前）と戻しの尺。戻しは気持ち速くする。 */
export const FOCUS_IN_DURATION = 0.46;
export const FOCUS_OUT_DURATION = 0.34;

/** 動きを控えるユーザー向けの短縮率と下限。 */
const REDUCED_PHASE_RATIO = 0.4;
const REDUCED_PHASE_FLOOR = 0.05;
const REDUCED_FOCUS_DURATION = 0.08;

export interface BookPose {
  /** スロット位置からの相対 x。 */
  x: number;
  z: number;
  yaw: number;
  scale: number;
}

export const SHELVED_POSE: BookPose = {
  x: 0,
  z: SHELVED_Z,
  yaw: SHELVED_YAW,
  scale: 1,
};

export const PRESENTED_POSE: BookPose = {
  x: 0,
  z: PRESENTED_Z,
  yaw: PRESENTED_YAW,
  scale: PRESENTED_SCALE,
};

export function browsePhaseDuration(
  phase: ActiveBrowsePhase,
  reducedMotion: boolean
): number {
  const base = BROWSE_PHASE_DURATION[phase];
  return reducedMotion
    ? Math.max(REDUCED_PHASE_FLOOR, base * REDUCED_PHASE_RATIO)
    : base;
}

export function focusDuration(
  direction: "in" | "out",
  reducedMotion: boolean
): number {
  if (reducedMotion) {
    return REDUCED_FOCUS_DURATION;
  }
  return direction === "in" ? FOCUS_IN_DURATION : FOCUS_OUT_DURATION;
}

/** 0..1 を滑らかに。両端の速度が 0 になるので繋ぎ目が見えない。 */
export function smoothstep(value: number): number {
  const t = clamp(value, 0, 1);
  return t * t * (3 - 2 * t);
}

function lerp(from: number, to: number, t: number): number {
  return from + (to - from) * t;
}

/**
 * ブラウズ中のポーズ。role は「今まで表に出ていた本(outgoing)」か
 * 「これから表に出る本(incoming)」か。自分の出番でないフェーズでは
 * 端の姿勢のまま静止する。
 */
export function browseMotionPose(
  role: "outgoing" | "incoming",
  phase: ActiveBrowsePhase,
  progress: number,
  rotationLaneZ: number
): BookPose {
  const t = smoothstep(progress);
  const phaseIndex = BROWSE_PHASE_ORDER.indexOf(phase);
  const isOutgoingTurn = phaseIndex <= BROWSE_PHASE_ORDER.indexOf("stow");

  if (role === "outgoing") {
    if (!isOutgoingTurn) {
      return SHELVED_POSE;
    }
    switch (phase) {
      case "retire":
        return {
          x: 0,
          z: lerp(PRESENTED_Z, rotationLaneZ, t),
          yaw: PRESENTED_YAW,
          scale: lerp(PRESENTED_SCALE, 1, t),
        };
      case "turn-out":
        return {
          x: 0,
          z: rotationLaneZ,
          yaw: lerp(PRESENTED_YAW, SHELVED_YAW, t),
          scale: 1,
        };
      default:
        return {
          x: 0,
          z: lerp(rotationLaneZ, SHELVED_Z, t),
          yaw: SHELVED_YAW,
          scale: 1,
        };
    }
  }

  if (isOutgoingTurn) {
    return SHELVED_POSE;
  }
  switch (phase) {
    case "draw":
      return {
        x: 0,
        z: lerp(SHELVED_Z, rotationLaneZ, t),
        yaw: SHELVED_YAW,
        scale: 1,
      };
    case "turn-in":
      return {
        x: 0,
        z: rotationLaneZ,
        yaw: lerp(SHELVED_YAW, PRESENTED_YAW, t),
        scale: 1,
      };
    default:
      return {
        x: 0,
        z: lerp(rotationLaneZ, PRESENTED_Z, t),
        yaw: PRESENTED_YAW,
        scale: lerp(1, PRESENTED_SCALE, t),
      };
  }
}

export interface FocusGeometry {
  /** 引き寄せ切ったときの z。 */
  z: number;
  /** 引き寄せ切ったときの x（右側に情報パネルを置く分だけ左へ寄せる）。 */
  x: number;
  scale: number;
}

export const DESKTOP_FOCUS: FocusGeometry = { z: 1.66, x: -0.58, scale: FOCUS_SCALE };
export const COMPACT_FOCUS: FocusGeometry = { z: 1.4, x: 0, scale: 0.92 };

/**
 * 表に出ている本を読む姿勢まで引き寄せる。
 *
 * 前半で z だけ動かして隣の本の列から完全に抜けさせ、後半で
 * 横移動と拡大をやる。1本のイージングで全部を同時に動かすと、
 * 引き寄せの初動で隣の本に肩が当たったように見える。
 */
export function focusedPose(progress: number, geometry: FocusGeometry): BookPose {
  const clearance = smoothstep(Math.min(1, progress / 0.55));
  const presentation = smoothstep(Math.max(0, (progress - 0.55) / 0.45));

  return {
    x: lerp(0, geometry.x, presentation),
    z: lerp(PRESENTED_Z, geometry.z, clearance),
    yaw: PRESENTED_YAW,
    scale: lerp(PRESENTED_SCALE, geometry.scale, presentation),
  };
}

/**
 * フレームレートに依存しない補間。lambda が大きいほど速く追従する。
 * 素朴な `current += (target - current) * 0.1` は 120Hz と 30Hz で
 * 挙動が変わってしまう。
 */
export function damp(
  current: number,
  target: number,
  lambda: number,
  delta: number
): number {
  return target + (current - target) * Math.exp(-lambda * delta);
}
