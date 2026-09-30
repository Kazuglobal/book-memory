"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";
import { useFrame, useThree } from "@react-three/fiber";
import { clamp } from "@/lib/shelf3d/layout";
import {
  BROWSE_CAMERA,
  BROWSE_CAMERA_COMPACT,
  BROWSE_TARGET,
  BROWSE_TARGET_COMPACT,
  READING_CENTER,
  type StageState,
} from "./stage";

/** 棚 ⇄ 見開き の切り替えにかける時間。 */
const READING_TRANSITION = 0.55;
const REDUCED_READING_TRANSITION = 0.08;

interface Props {
  stage: StageState;
  compact: boolean;
  /** 読書モードに入っているか。stage.readingProgress はここで駆動する。 */
  reading: boolean;
  reducedMotion: boolean;
  /** 見開き全体の半分の大きさ。画面内に収める距離の計算に使う。 */
  spreadHalfExtent: { x: number; y: number };
  /** 右側に情報パネルを置く分、構図を左へずらす量（0〜1 の画面比）。 */
  detailBias: number;
  /**
   * 見本の棚（LP）のスマホ用の構図。下に情報カードが重なるので、選んだ本を
   * 近づけて（大きく見せて）少し上へ寄せ、表紙の下部をカードで隠さない。
   */
  demoFraming?: boolean;
}

/** demoFraming（スマホ）で、画面全体を上へ寄せる量（ワールド単位）。 */
const DEMO_COMPACT_LIFT = 0.8;
/**
 * demoFraming（スマホ）で棚を見渡すときのカメラ。通常のスマホ用（z 8.9）だと
 * 手前に出した本が画面の 4 割ほどしかなく、情報カードが表紙の下に重なる。
 * 近づけて本を大きく見せ、視線を下げて上へ寄せる。
 */
const DEMO_COMPACT_CAMERA = new THREE.Vector3(0, BROWSE_CAMERA_COMPACT.y - DEMO_COMPACT_LIFT, 6.9);
const DEMO_COMPACT_TARGET = new THREE.Vector3(0, BROWSE_TARGET_COMPACT.y - DEMO_COMPACT_LIFT, 0.12);

const scratchCamera = new THREE.Vector3();
const scratchTarget = new THREE.Vector3();

/**
 * 与えられた大きさが画角に収まるカメラ距離を求める。
 * 画面が縦長でも横長でも切れないように、縦横の必要距離の大きい方を採る。
 */
function fitDistance(
  camera: THREE.PerspectiveCamera,
  halfWidth: number,
  halfHeight: number
): number {
  const vFov = THREE.MathUtils.degToRad(camera.fov);
  const byHeight = halfHeight / Math.tan(vFov / 2);
  const hFov = 2 * Math.atan(Math.tan(vFov / 2) * camera.aspect);
  const byWidth = halfWidth / Math.tan(hFov / 2);
  return Math.max(byHeight, byWidth) * 1.04;
}

/**
 * カメラを動かす唯一の場所。棚 → 引き寄せ → 見開き の3状態を
 * 1本の補間でつなぐ。
 */
export default function CameraRig({
  stage,
  compact,
  reading: readingMode,
  reducedMotion,
  spreadHalfExtent,
  detailBias,
  demoFraming = false,
}: Props) {
  const camera = useThree((state) => state.camera) as THREE.PerspectiveCamera;
  const width = useThree((state) => state.size.width);
  const targetRef = useRef(BROWSE_TARGET.clone());

  // 画角は画面幅に追従させる。狭い画面で 27° のままだと棚が
  // 数冊しか入らず、どこにいるのか分からなくなる。
  useEffect(() => {
    camera.fov = width < 600 ? 34 : width < 920 ? 30 : 27;
    camera.updateProjectionMatrix();
  }, [camera, width]);

  useFrame((_state, rawDelta) => {
    const delta = Math.min(rawDelta, 0.05);
    const readingStep =
      delta / (reducedMotion ? REDUCED_READING_TRANSITION : READING_TRANSITION);
    stage.readingProgress = clamp(
      stage.readingProgress + (readingMode ? readingStep : -readingStep),
      0,
      1
    );

    const reading = stage.readingProgress;
    const focus = stage.focusProgress;

    // 棚 → 引き寄せ
    const lifted = compact && demoFraming;
    const browseCamera = lifted ? DEMO_COMPACT_CAMERA : compact ? BROWSE_CAMERA_COMPACT : BROWSE_CAMERA;
    const browseTarget = lifted ? DEMO_COMPACT_TARGET : compact ? BROWSE_TARGET_COMPACT : BROWSE_TARGET;
    const focusX = stage.focusPosition.x + (compact ? 0 : 0.62);
    const focusDistance = compact ? 4.4 : 3.9;
    // 視線を下げると、本は画面の上へ寄って見える。
    const lift = lifted ? DEMO_COMPACT_LIFT : 0;
    scratchCamera.set(
      THREE.MathUtils.lerp(browseCamera.x, focusX, focus),
      THREE.MathUtils.lerp(browseCamera.y, stage.focusPosition.y + 0.12 - lift, focus),
      THREE.MathUtils.lerp(browseCamera.z, stage.focusPosition.z + focusDistance, focus)
    );
    scratchTarget.set(
      THREE.MathUtils.lerp(browseTarget.x, stage.focusPosition.x, focus),
      THREE.MathUtils.lerp(browseTarget.y, stage.focusPosition.y - lift, focus),
      THREE.MathUtils.lerp(browseTarget.z, stage.focusPosition.z, focus)
    );

    // 引き寄せ → 見開き
    if (reading > 0) {
      const distance = fitDistance(camera, spreadHalfExtent.x, spreadHalfExtent.y);
      // パネル分だけ被写体を左に寄せる。カメラを平行移動させるので
      // 注視点との相対関係は保たれ、見開きが歪まない。
      const bias = compact ? 0 : spreadHalfExtent.x * detailBias;
      scratchCamera.set(
        THREE.MathUtils.lerp(scratchCamera.x, READING_CENTER.x + bias, reading),
        THREE.MathUtils.lerp(scratchCamera.y, READING_CENTER.y, reading),
        THREE.MathUtils.lerp(scratchCamera.z, READING_CENTER.z + distance, reading)
      );
      scratchTarget.set(
        THREE.MathUtils.lerp(scratchTarget.x, READING_CENTER.x + bias, reading),
        THREE.MathUtils.lerp(scratchTarget.y, READING_CENTER.y, reading),
        THREE.MathUtils.lerp(scratchTarget.z, READING_CENTER.z, reading)
      );
    }

    const smoothing = 1 - Math.exp(-14 * delta);
    camera.position.lerp(scratchCamera, smoothing);
    targetRef.current.lerp(scratchTarget, smoothing);
    camera.lookAt(targetRef.current);
  });

  return null;
}
