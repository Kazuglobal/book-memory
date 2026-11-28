"use client";

import { useEffect, useMemo, useRef } from "react";
import type { MutableRefObject } from "react";
import * as THREE from "three";
import { Canvas } from "@react-three/fiber";
import { SHELF_COLORS, clothPaletteFor } from "@/lib/shelf3d/palette";
import CameraRig from "./CameraRig";
import OpenBook, { SPREAD_HALF_EXTENT, type ReaderControls } from "./OpenBook";
import ShelfScene, { type Shelf3DBook, type ShelfControls } from "./ShelfScene";
import { BROWSE_CAMERA, createStageState } from "./stage";
import type { PageSource } from "./usePageFaces";

interface Props {
  books: readonly Shelf3DBook[];
  brandLabel: string;
  reducedMotion: boolean;
  compact: boolean;
  focused: boolean;
  reading: boolean;
  readingBookId: string | null;
  readingPages: readonly PageSource[];
  spread: number;
  bodyFont: string;
  /** 画面内にあるか。外れているあいだは描画を止める。 */
  active: boolean;
  /** React 側が持っている選択中の本。表紙面の描画を絞るのに使う。 */
  activeIndex: number;
  onActiveIndexChange(index: number): void;
  onOpen(index: number): void;
  onSpreadChange(next: number): void;
  shelfControlsRef: MutableRefObject<ShelfControls | null>;
  readerControlsRef: MutableRefObject<ReaderControls | null>;
  /** WebGL のレンダラーができたら呼ぶ（LP が CSS 版から切り替える合図）。 */
  onReady?: () => void;
  /** WebGL コンテキストが失われたら呼ぶ（CSS フォールバックへ安全に戻す）。 */
  onContextLost?: () => void;
  /** 見本の棚（LP）。スマホでは選んだ本を大きく・上寄せにする。 */
  demo?: boolean;
}

export default function ShelfCanvas({
  books,
  brandLabel,
  reducedMotion,
  compact,
  focused,
  reading,
  readingBookId,
  readingPages,
  spread,
  bodyFont,
  active,
  activeIndex,
  onActiveIndexChange,
  onOpen,
  onSpreadChange,
  shelfControlsRef,
  readerControlsRef,
  onReady,
  onContextLost,
  demo = false,
}: Props) {
  const stage = useMemo(() => createStageState(), []);
  const clothColor = useMemo(
    () => (readingBookId ? clothPaletteFor(readingBookId).cloth : SHELF_COLORS.board),
    [readingBookId]
  );
  const onContextLostRef = useRef(onContextLost);
  const contextCleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    onContextLostRef.current = onContextLost;
  }, [onContextLost]);

  useEffect(() => {
    return () => {
      contextCleanupRef.current?.();
      contextCleanupRef.current = null;
    };
  }, []);

  return (
    <Canvas
      // 端末の DPR をそのまま使うとローエンド機で一気に落ちる。
      dpr={[1, compact ? 1.5 : 1.75]}
      // 画面外では1フレームも回さない。減衰アニメーションがあるので
      // 表示中は "always"（demand だと動きが途中で止まる）。
      frameloop={active ? "always" : "never"}
      // true は PCFSoftShadowMap を選ぶが、three r183 では非推奨で、毎回警告を
      // 出して PCFShadowMap に落とす。最初から PCFShadowMap を頼む（見た目は同じ）。
      shadows="percentage"
      gl={{ antialias: true, powerPreference: "high-performance" }}
      camera={{
        fov: 27,
        near: 0.08,
        far: 80,
        position: [BROWSE_CAMERA.x, BROWSE_CAMERA.y, BROWSE_CAMERA.z],
      }}
      onCreated={({ gl, scene }) => {
        gl.toneMapping = THREE.ACESFilmicToneMapping;
        gl.toneMappingExposure = 1.03;
        scene.background = new THREE.Color(SHELF_COLORS.backdrop);
        contextCleanupRef.current?.();
        const canvas = gl.domElement;
        const handleContextLost = () => {
          onContextLostRef.current?.();
        };
        canvas.addEventListener("webglcontextlost", handleContextLost);
        contextCleanupRef.current = () => {
          canvas.removeEventListener("webglcontextlost", handleContextLost);
        };
        onReady?.();
      }}
    >
      <ShelfScene
        books={books}
        brandLabel={brandLabel}
        reducedMotion={reducedMotion}
        compact={compact}
        activeIndex={activeIndex}
        stage={stage}
        focused={focused || reading}
        hidden={reading}
        onActiveIndexChange={onActiveIndexChange}
        onOpen={onOpen}
        controlsRef={shelfControlsRef}
      />
      {/* key に本の id を入れて、別の絵本を開いたら必ずマウントし直す。
          ページのテクスチャキャッシュはページ番号だけで引いているので、
          使い回すと前の絵本の挿絵と本文がそのまま出てしまう。 */}
      <OpenBook
        key={readingBookId ?? "none"}
        pages={readingPages}
        spread={spread}
        visible={reading}
        reducedMotion={reducedMotion}
        fontFamily={bodyFont}
        clothColor={clothColor}
        onSpreadChange={onSpreadChange}
        controlsRef={readerControlsRef}
      />
      <CameraRig
        stage={stage}
        compact={compact}
        reading={reading}
        reducedMotion={reducedMotion}
        spreadHalfExtent={SPREAD_HALF_EXTENT}
        // 読書中は横に情報パネルを置かないので、見開きは中央に置く。
        detailBias={0}
        demoFraming={demo}
      />
    </Canvas>
  );
}
