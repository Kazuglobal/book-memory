"use client";

import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { SHELF_BOARD_HEIGHT, SHELF_TOP } from "@/lib/shelf3d/layout";
import { SHELF_COLORS } from "@/lib/shelf3d/palette";

interface Props {
  boardWidth: number;
  boardCenterX: number;
  /** 読書中は棚を隠す。描画コストがそのまま浮く。 */
  visible: boolean;
}

/**
 * 棚そのものと背景。ケースは作らず、1枚の長い板と手前の飾り縁だけで
 * 「どこまでも続く棚」に見せる。本の列より左右に大きくはみ出させて
 * 端が見えないようにしているのがポイント。
 */
export default function ShelfStage({ boardWidth, boardCenterX, visible }: Props) {
  const board = useMemo(
    () => new RoundedBoxGeometry(boardWidth, SHELF_BOARD_HEIGHT, 1.72, 4, 0.045),
    [boardWidth]
  );
  const lip = useMemo(
    () => new RoundedBoxGeometry(boardWidth, 0.12, 0.16, 3, 0.025),
    [boardWidth]
  );

  useEffect(() => () => board.dispose(), [board]);
  useEffect(() => () => lip.dispose(), [lip]);

  return (
    <group visible={visible}>
      <mesh
        geometry={board}
        position={[boardCenterX, SHELF_TOP - SHELF_BOARD_HEIGHT / 2 - 0.03, 0]}
        receiveShadow
        castShadow
      >
        <meshStandardMaterial color={SHELF_COLORS.board} roughness={0.62} metalness={0.03} />
      </mesh>
      <mesh
        geometry={lip}
        position={[boardCenterX, SHELF_TOP - 0.11, 0.85]}
        receiveShadow
        castShadow
      >
        <meshPhysicalMaterial
          color={SHELF_COLORS.boardEdge}
          roughness={0.46}
          clearcoat={0.14}
          clearcoatRoughness={0.5}
        />
      </mesh>
    </group>
  );
}

/** 壁と床。fog と同じ色にして、遠景が自然に溶けるようにする。 */
export function ShelfBackdrop() {
  return (
    <group>
      <mesh position={[0, 5, -3.2]} receiveShadow>
        <planeGeometry args={[40, 20]} />
        <meshStandardMaterial color={SHELF_COLORS.wall} roughness={1} metalness={0} />
      </mesh>
      <mesh position={[0, -0.24, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[44, 20]} />
        <meshStandardMaterial color={SHELF_COLORS.floor} roughness={0.94} metalness={0} />
      </mesh>
    </group>
  );
}

/**
 * 照明。IBL は使わない（外部 .hdr を読むと CSP の connect-src 'self' に
 * 引っかかるうえ、初回ロードが重くなる）。方向光1灯＋補助で十分に
 * 布地の質感が出る。
 */
export function ShelfLights({ compact }: { compact: boolean }) {
  return (
    <>
      <hemisphereLight args={["#fff8ea", "#6e5848", 2.4]} />
      <directionalLight
        position={[-4.2, 7.4, 5.5]}
        intensity={4.4}
        color="#fff6e7"
        castShadow
        shadow-mapSize-width={compact ? 1024 : 2048}
        shadow-mapSize-height={compact ? 1024 : 2048}
        shadow-camera-left={-8}
        shadow-camera-right={8}
        shadow-camera-top={6}
        shadow-camera-bottom={-2}
        shadow-camera-near={0.5}
        shadow-camera-far={22}
        shadow-bias={-0.0005}
      />
      <directionalLight position={[5, 3, -4]} intensity={2} color="#c8d5e5" />
      <pointLight position={[-3, 0.4, 3.2]} intensity={1.2} distance={10} decay={2} color="#d79b72" />
    </>
  );
}

export function ShelfFog() {
  const fog = useMemo(() => new THREE.Fog(SHELF_COLORS.backdrop, 11, 27), []);
  return <primitive object={fog} attach="fog" />;
}
