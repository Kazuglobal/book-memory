"use client";

import * as THREE from "three";

/**
 * カメラを動かしてよいのは CameraRig だけ、という取り決めのための箱。
 *
 * 棚のシーンと読書のシーンがそれぞれカメラへ書き込むと、切り替えの
 * 一瞬だけ両方が別の値を書いて画がガクつく。各シーンは「自分が
 * どこを見せたいか」をここへ置くだけにして、実際の適用は1か所に集める。
 */
export interface StageState {
  /** 読書モードへの遷移量。0 = 棚、1 = 見開き。 */
  readingProgress: number;
  /** 読む直前の引き寄せ量。0 = 棚に並んでいる、1 = 引き寄せ切り。 */
  focusProgress: number;
  /** 引き寄せている本のワールド座標。 */
  focusPosition: THREE.Vector3;
}

export function createStageState(): StageState {
  return {
    readingProgress: 0,
    focusProgress: 0,
    focusPosition: new THREE.Vector3(0, 1.3, 0.12),
  };
}

/** 見開きを置く位置。 */
export const READING_CENTER = new THREE.Vector3(0, 1.34, 0.55);
/** 棚を見渡すときのカメラと注視点。 */
export const BROWSE_CAMERA = new THREE.Vector3(0, 1.46, 6.6);
/**
 * 縦長の画面用。近いままだと本が画面いっぱいになって
 * 「棚を眺めている」感じが消え、下に重ねた書名とも重なる。
 */
export const BROWSE_CAMERA_COMPACT = new THREE.Vector3(0, 1.62, 8.9);
export const BROWSE_TARGET = new THREE.Vector3(0, 1.3, 0.12);
export const BROWSE_TARGET_COMPACT = new THREE.Vector3(0, 1.42, 0.12);
