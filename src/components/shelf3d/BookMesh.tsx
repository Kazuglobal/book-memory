"use client";

import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { type ShelfSlot, spinePlaneSize } from "@/lib/shelf3d/layout";
import { SHELF_COLORS, clothPaletteFor } from "@/lib/shelf3d/palette";
import type { BookTextures } from "./useBookTextures";

/** 表紙の板の厚み。 */
const BOARD_DEPTH = 0.032;
/** 表紙より内側に何を置くかの微小オフセット。z ファイティング回避用。 */
const ART_OFFSET = 0.004;
const TITLE_OFFSET = 0.006;

interface Props {
  slot: ShelfSlot;
  textures: BookTextures;
  /** 棚から浮かせた状態（読む直前）かどうか。わずかに艶を足す。 */
  highlighted: boolean;
  /** 表紙面を描くか。棚に差さっている本は背表紙しか見えない。 */
  showFront: boolean;
  onSelect: () => void;
  onHover: (hovering: boolean) => void;
  groupRef: (group: THREE.Group | null) => void;
}

function useDisposable<T extends { dispose(): void }>(factory: () => T, deps: unknown[]): T {
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const value = useMemo(factory, deps);
  useEffect(() => () => value.dispose(), [value]);
  return value;
}

export default function BookMesh({
  slot,
  textures,
  highlighted,
  showFront,
  onSelect,
  onHover,
  groupRef,
}: Props) {
  const { width, height, thickness } = slot;
  const cloth = useMemo(() => clothPaletteFor(slot.id), [slot.id]);

  const pageBlock = useDisposable(
    () =>
      new RoundedBoxGeometry(
        width - 0.07,
        height - 0.1,
        Math.max(0.06, thickness - 0.05),
        3,
        0.016
      ),
    [width, height, thickness]
  );
  const board = useDisposable(
    () => new RoundedBoxGeometry(width, height, BOARD_DEPTH, 4, 0.022),
    [width, height]
  );
  const spineBar = useDisposable(
    () => new RoundedBoxGeometry(0.05, height - 0.008, thickness + 0.01, 3, 0.016),
    [height, thickness]
  );
  const headband = useDisposable(() => {
    const geometry = new THREE.CylinderGeometry(0.015, 0.015, width - 0.09, 10);
    geometry.rotateZ(Math.PI / 2);
    return geometry;
  }, [width]);
  const coverPlane = useDisposable(
    () => new THREE.PlaneGeometry(width - 0.055, height - 0.055),
    [width, height]
  );
  const spinePlane = useDisposable(() => {
    const plane = spinePlaneSize({ height, thickness });
    return new THREE.PlaneGeometry(plane.width, plane.height);
  }, [thickness, height]);
  const pickBox = useDisposable(
    () => new THREE.BoxGeometry(width, height, thickness + 0.06),
    [width, height, thickness]
  );

  const halfDepth = thickness * 0.5;
  const spineX = -width * 0.5 + 0.02;
  const headbandY = height * 0.5 - 0.042;

  return (
    <group
      ref={groupRef}
      onClick={(event) => {
        event.stopPropagation();
        onSelect();
      }}
      onPointerOver={(event) => {
        event.stopPropagation();
        onHover(true);
      }}
      onPointerOut={() => onHover(false)}
    >
      {/* 小口（紙の束）。影は表紙板と背が落とすので、ここは受けるだけ。
          castShadow を付けるとシャドウマップ側のドローコールが倍になる。 */}
      <mesh geometry={pageBlock} receiveShadow>
        <meshStandardMaterial color={SHELF_COLORS.pageBlock} roughness={0.88} />
      </mesh>

      {/* 表紙・裏表紙の板 */}
      <mesh geometry={board} position={[0, 0, halfDepth - BOARD_DEPTH / 2]} castShadow receiveShadow>
        <meshPhysicalMaterial
          color={cloth.cloth}
          roughness={0.78}
          metalness={0}
          sheen={0.36}
          sheenColor={cloth.foil}
          sheenRoughness={0.82}
          clearcoat={highlighted ? 0.12 : 0.03}
          clearcoatRoughness={0.7}
        />
      </mesh>
      <mesh geometry={board} position={[0, 0, -halfDepth + BOARD_DEPTH / 2]} castShadow receiveShadow>
        <meshPhysicalMaterial
          color={cloth.cloth}
          roughness={0.8}
          metalness={0}
          sheen={0.3}
          sheenColor={cloth.foil}
          sheenRoughness={0.85}
        />
      </mesh>

      {/* 背 */}
      <mesh geometry={spineBar} position={[spineX, 0, 0]} castShadow receiveShadow>
        <meshPhysicalMaterial
          color={cloth.cloth}
          roughness={0.74}
          sheen={0.4}
          sheenColor={cloth.foil}
          sheenRoughness={0.8}
        />
      </mesh>

      {/* 花布 */}
      <mesh geometry={headband} position={[0, headbandY, 0]}>
        <meshPhysicalMaterial color={cloth.headband} roughness={0.62} metalness={0.18} />
      </mesh>
      <mesh geometry={headband} position={[0, -headbandY, 0]}>
        <meshPhysicalMaterial color={cloth.headband} roughness={0.62} metalness={0.18} />
      </mesh>

      {/* 表紙の絵。板そのものではなく薄い板を浮かせて貼る。
          box の面ごとにマテリアルを分けるより、後から差し替えやすい。 */}
      {showFront && textures.cover && (
        <mesh geometry={coverPlane} position={[0, 0, halfDepth + ART_OFFSET]}>
          <meshPhysicalMaterial
            map={textures.cover}
            roughness={0.66}
            metalness={0.02}
            clearcoat={0.08}
            clearcoatRoughness={0.48}
          />
        </mesh>
      )}
      {showFront && textures.title && (
        <mesh geometry={coverPlane} position={[0, 0, halfDepth + TITLE_OFFSET]}>
          <meshBasicMaterial map={textures.title} transparent depthWrite={false} />
        </mesh>
      )}

      {/* 背表紙の文字 */}
      {textures.spine && (
        <mesh
          geometry={spinePlane}
          position={[-width * 0.5 - 0.008, 0, 0]}
          rotation={[0, -Math.PI / 2, 0]}
        >
          <meshBasicMaterial map={textures.spine} transparent />
        </mesh>
      )}

      {/* クリック判定用。透明にしているだけで visible は true のまま。
          three の Raycaster は visible=false のオブジェクトを飛ばすため。 */}
      <mesh geometry={pickBox}>
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
    </group>
  );
}
