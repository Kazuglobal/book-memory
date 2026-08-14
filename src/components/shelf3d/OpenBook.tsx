"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { MutableRefObject } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import { clamp } from "@/lib/shelf3d/layout";
import { smoothstep } from "@/lib/shelf3d/motion";
import { SHELF_COLORS } from "@/lib/shelf3d/palette";
import { pageIndexFor, spreadCount } from "@/lib/shelf3d/spreads";
import { READING_CENTER } from "./stage";
import { PAGE_IMAGE_ASPECT, usePageFaces, type PageFace, type PageSource } from "./usePageFaces";

export const PAGE_WIDTH = 1.24;
export const PAGE_HEIGHT = 1.8;
/** 見開き全体の半分の大きさ。カメラの寄り具合の計算に渡す。 */
export const SPREAD_HALF_EXTENT = { x: PAGE_WIDTH * 1.08, y: PAGE_HEIGHT * 0.58 };

const IMAGE_WIDTH = 1.1;
const IMAGE_HEIGHT = 0.92;
const IMAGE_CENTER_Y = 0.4;
const TEXT_WIDTH = 1.06;
const TEXT_HEIGHT = 0.74;
const TEXT_CENTER_Y = -0.49;

const TURN_DURATION = 0.62;
const REDUCED_TURN_DURATION = 0.1;

export interface ReaderControls {
  next(): void;
  previous(): void;
}

interface Props {
  pages: readonly PageSource[];
  spread: number;
  visible: boolean;
  reducedMotion: boolean;
  fontFamily: string;
  clothColor: string;
  onSpreadChange(next: number): void;
  controlsRef: MutableRefObject<ReaderControls | null>;
}


/** 1ページ分の面。紙・絵・本文の3枚重ね。 */
function PageFaceMesh({
  face,
  flipped,
}: {
  face: PageFace | null;
  flipped: boolean;
}) {
  // 表と裏を同じ位置に置くと z ファイティングするので、ごくわずかに
  // 前後へずらす。裏面はグループごと反転させるため、ローカルの +Z が
  // 親から見た -Z になる点に注意。
  return (
    <group
      rotation={flipped ? [0, Math.PI, 0] : [0, 0, 0]}
      position={[0, 0, flipped ? -0.0015 : 0.0015]}
    >
      {/* 紙の下地。本文テクスチャは meshBasicMaterial（陰影なし）なので、
          下地だけライティングを受けると同じ紙なのに色が変わって見える。 */}
      <mesh>
        <planeGeometry args={[PAGE_WIDTH, PAGE_HEIGHT]} />
        <meshBasicMaterial color={SHELF_COLORS.paperCard} toneMapped={false} />
      </mesh>
      {face?.image && (
        <mesh position={[0, IMAGE_CENTER_Y, 0.001]}>
          <planeGeometry args={[IMAGE_WIDTH, IMAGE_HEIGHT]} />
          <meshBasicMaterial map={face.image} toneMapped={false} />
        </mesh>
      )}
      {face?.text && (
        <mesh position={[0, TEXT_CENTER_Y, 0.001]}>
          <planeGeometry args={[TEXT_WIDTH, TEXT_HEIGHT]} />
          <meshBasicMaterial map={face.text} toneMapped={false} />
        </mesh>
      )}
    </group>
  );
}

export default function OpenBook({
  pages,
  spread,
  visible,
  reducedMotion,
  fontFamily,
  clothColor,
  onSpreadChange,
  controlsRef,
}: Props) {
  const total = spreadCount(pages.length);
  const [turn, setTurn] = useState<{ direction: 1 | -1; from: number } | null>(null);
  const progressRef = useRef(0);
  const leafRef = useRef<THREE.Group>(null);
  const spreadRef = useRef(spread);
  spreadRef.current = spread;
  const turnRef = useRef(turn);
  turnRef.current = turn;

  const faces = usePageFaces(pages, spread * 2, 4, fontFamily);
  // faces は読み込みが進むたびに新しい Map になるので、
  // ここの useMemo も追従して再計算される。
  const faceAt = useCallback(
    (index: number): PageFace | null => faces.get(index) ?? null,
    [faces]
  );

  /**
   * めくりを確定させる。useFrame（通常）と保険の setTimeout の
   * 両方から呼ばれるので、二重に確定しないよう今の turn と照合する。
   */
  const commitTurn = useCallback(
    (target: { direction: 1 | -1; from: number }) => {
      if (turnRef.current !== target) {
        return;
      }
      progressRef.current = 0;
      setTurn(null);
      onSpreadChange(clamp(target.from + target.direction, 0, total));
    },
    [onSpreadChange, total]
  );

  // めくりの完了は useFrame が進める。ただしタブが背面に回ったり
  // WebGL コンテキストを失ったりするとループが止まり、めくりかけの
  // まま二度と操作できなくなる。所要時間を過ぎても終わっていなければ
  // ここで確定させる。
  useEffect(() => {
    if (!turn) {
      return;
    }
    const duration = reducedMotion ? REDUCED_TURN_DURATION : TURN_DURATION;
    const timer = setTimeout(() => commitTurn(turn), duration * 1000 + 500);
    return () => clearTimeout(timer);
  }, [commitTurn, reducedMotion, turn]);

  useEffect(() => {
    controlsRef.current = {
      next: () => {
        if (turnRef.current || spreadRef.current >= total) {
          return;
        }
        progressRef.current = 0;
        setTurn({ direction: 1, from: spreadRef.current });
      },
      previous: () => {
        if (turnRef.current || spreadRef.current <= 0) {
          return;
        }
        progressRef.current = 0;
        setTurn({ direction: -1, from: spreadRef.current });
      },
    };
    return () => {
      controlsRef.current = null;
    };
  }, [controlsRef, total]);

  // めくり中に見せるページの割り当て。
  // めくっている葉の下から「次の見開き」が現れるようにする。
  const layout = useMemo(() => {
    if (!turn) {
      return {
        left: faceAt(pageIndexFor(spread, "left")),
        right: faceAt(pageIndexFor(spread, "right")),
        leafFront: null as PageFace | null,
        leafBack: null as PageFace | null,
      };
    }
    if (turn.direction === 1) {
      const s = turn.from;
      return {
        left: faceAt(pageIndexFor(s, "left")),
        right: faceAt(pageIndexFor(s + 1, "right")),
        leafFront: faceAt(pageIndexFor(s, "right")),
        leafBack: faceAt(pageIndexFor(s + 1, "left")),
      };
    }
    const s = turn.from;
    return {
      left: faceAt(pageIndexFor(s - 1, "left")),
      right: faceAt(pageIndexFor(s, "right")),
      leafFront: faceAt(pageIndexFor(s - 1, "right")),
      leafBack: faceAt(pageIndexFor(s, "left")),
    };
  }, [faceAt, spread, turn]);

  useFrame((_state, rawDelta) => {
    const leaf = leafRef.current;
    if (!leaf) {
      return;
    }
    const active = turnRef.current;
    if (!active) {
      leaf.visible = false;
      return;
    }

    leaf.visible = true;
    const duration = reducedMotion ? REDUCED_TURN_DURATION : TURN_DURATION;
    progressRef.current = clamp(progressRef.current + Math.min(rawDelta, 0.05) / duration, 0, 1);
    const t = smoothstep(progressRef.current);
    const angle = active.direction === 1 ? t * Math.PI : (1 - t) * Math.PI;

    leaf.rotation.y = angle;
    // めくっている最中だけ紙をわずかに持ち上げる。真っ平らのまま
    // 回ると板が回転しているように見えてしまう。
    const lift = Math.sin(Math.PI * progressRef.current);
    leaf.position.z = 0.005 + lift * 0.05;
    leaf.rotation.z = (active.direction === 1 ? -1 : 1) * lift * 0.025;

    if (progressRef.current >= 1) {
      commitTurn(active);
    }
  });

  return (
    <group position={READING_CENTER} visible={visible}>
      {/* 開いた表紙。見開きの後ろに一枚敷いて、紙が浮いて見えないようにする。 */}
      <mesh position={[0, 0, -0.03]} receiveShadow>
        <planeGeometry args={[PAGE_WIDTH * 2 + 0.1, PAGE_HEIGHT + 0.1]} />
        <meshStandardMaterial color={clothColor} roughness={0.8} />
      </mesh>
      {/* 綴じの影 */}
      <mesh position={[0, 0, 0.002]}>
        <planeGeometry args={[0.09, PAGE_HEIGHT]} />
        <meshBasicMaterial color="#000000" transparent opacity={0.14} depthWrite={false} />
      </mesh>

      <group position={[-PAGE_WIDTH / 2, 0, 0]}>
        <PageFaceMesh face={layout.left} flipped={false} />
      </group>
      <group position={[PAGE_WIDTH / 2, 0, 0]}>
        <PageFaceMesh face={layout.right} flipped={false} />
      </group>

      {/* めくられる葉。綴じ位置を軸にして回す。 */}
      <group ref={leafRef} position={[0, 0, 0.005]}>
        <group position={[PAGE_WIDTH / 2, 0, 0]}>
          <PageFaceMesh face={layout.leafFront} flipped={false} />
          <PageFaceMesh face={layout.leafBack} flipped />
        </group>
      </group>
    </group>
  );
}
