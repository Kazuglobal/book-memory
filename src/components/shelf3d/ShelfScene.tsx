"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { MutableRefObject } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import type { StageState } from "./stage";
import {
  SHELF_TOP,
  clamp,
  computeShelfLayout,
  spinePlaneSize,
  xAtIndex,
  type ShelfLayout,
} from "@/lib/shelf3d/layout";
import {
  BROWSE_PHASE_ORDER,
  COMPACT_FOCUS,
  DESKTOP_FOCUS,
  PRESENTED_POSE,
  SHELVED_POSE,
  browseMotionPose,
  browsePhaseDuration,
  damp,
  focusDuration,
  focusedPose,
  type ActiveBrowsePhase,
  type BookPose,
} from "@/lib/shelf3d/motion";
import { clothPaletteFor } from "@/lib/shelf3d/palette";
import BookMesh from "./BookMesh";
import ShelfStage, { ShelfBackdrop, ShelfFog, ShelfLights } from "./ShelfStage";
import { useBookTextures } from "./useBookTextures";

export interface Shelf3DBook {
  id: string;
  title: string;
  authorName: string | null;
  coverImagePath: string | null;
  pageCount?: number;
}

export interface ShelfControls {
  beginDrag(): void;
  dragBy(pixels: number, viewportWidth: number): void;
  endDrag(): void;
  wheelBy(delta: number): void;
  browseBy(step: number): void;
  browseTo(index: number): void;
}

interface Props {
  books: readonly Shelf3DBook[];
  brandLabel: string;
  reducedMotion: boolean;
  compact: boolean;
  /** React 側が持つ選択中の本。表紙面を描くかどうかの判断に使う。 */
  activeIndex: number;
  /** カメラへ渡す構図の希望。実際にカメラを動かすのは CameraRig。 */
  stage: StageState;
  /** 読む直前の引き寄せ。 */
  focused: boolean;
  /** 読書中。棚ごと非表示にして描画コストを空ける。 */
  hidden: boolean;
  onActiveIndexChange(index: number): void;
  /** 表に出ている本がクリックされた。 */
  onOpen(index: number): void;
  controlsRef: MutableRefObject<ShelfControls | null>;
}

/**
 * テクスチャを用意する範囲と、捨てる範囲。ヒステリシスで往復を防ぐ。
 * 携帯では表紙画像のダウンロード量がそのまま通信量になるので狭くする。
 */
function textureActivateRadius(compact: boolean): number {
  return compact ? 4 : 8;
}
/**
 * 常駐させる上限。activate に少しだけ余裕を足した値にする。
 * ここを大きく取ると「捨てる判定」が働くまでの窓がそのまま
 * 常駐テクスチャ数になり、携帯で20冊分以上を抱え込む。
 */
function textureReleaseRadius(compact: boolean): number {
  return textureActivateRadius(compact) + 2;
}
/** メッシュを描画する範囲。1冊あたり8〜10ドローコールかかる。 */
function visibleRadius(compact: boolean): number {
  return compact ? 6 : 10;
}

interface Transition {
  from: number | null;
  to: number | null;
  phaseIndex: number;
  progress: number;
}

function BookSlot({
  book,
  slot,
  brandLabel,
  texturesEnabled,
  highlighted,
  showFront,
  onSelect,
  onHover,
  register,
}: {
  book: Shelf3DBook;
  slot: ShelfLayout["slots"][number];
  brandLabel: string;
  texturesEnabled: boolean;
  highlighted: boolean;
  showFront: boolean;
  onSelect: () => void;
  onHover: (hovering: boolean) => void;
  register: (index: number, group: THREE.Group | null) => void;
}) {
  // 背表紙の絵も、本体の布（BookMesh）と同じ色にする。渡さないと既定の
  // アクセント色一色になり、棚の背表紙が全部同じ色に見えてしまう。
  // 背表紙だけに効く spineColor で渡す（表紙の自動生成と罫の色は変えない）。
  const clothColor = useMemo(() => clothPaletteFor(book.id).cloth, [book.id]);
  // 背表紙の面の縦横比。縦書きの字が細い本で横に潰れないように描き分ける。
  const spinePlane = spinePlaneSize(slot);
  const spineAspect = spinePlane.width / spinePlane.height;
  const textures = useBookTextures(
    {
      id: book.id,
      title: book.title,
      authorName: book.authorName,
      brandLabel,
      coverImagePath: book.coverImagePath,
      spineColor: clothColor,
      spineAspect,
    },
    texturesEnabled
  );

  const groupRef = useCallback(
    (group: THREE.Group | null) => register(slot.index, group),
    [register, slot.index]
  );

  return (
    // slot グループは棚上の定位置。アニメーションは中の content 側だけが持つ。
    <group position={[slot.x, SHELF_TOP + slot.height * 0.5, 0.04]}>
      <BookMesh
        slot={slot}
        textures={textures}
        highlighted={highlighted}
        showFront={showFront}
        onSelect={onSelect}
        onHover={onHover}
        groupRef={groupRef}
      />
    </group>
  );
}

export default function ShelfScene({
  books,
  brandLabel,
  reducedMotion,
  compact,
  activeIndex,
  stage,
  focused,
  hidden,
  onActiveIndexChange,
  onOpen,
  controlsRef,
}: Props) {
  const layout = useMemo(
    () => computeShelfLayout(books.map((book) => ({ id: book.id, pageCount: book.pageCount }))),
    [books]
  );
  const lastIndex = Math.max(0, layout.slots.length - 1);

  const shelfGroupRef = useRef<THREE.Group>(null);
  const contentRefs = useRef<Map<number, THREE.Group>>(new Map());

  // 位置は React 側の選択から始める。ShelfCanvas は動的 import なので、
  // 読み込みが終わる前に押された「つぎの絵本」は controls が無くて
  // React 側にしか反映されない。0 から始めるとマウント直後に
  // その選択を打ち消して1冊目へ戻してしまう。
  const scrollRef = useRef({
    value: activeIndex,
    target: activeIndex,
    lastInputAt: 0,
    dragging: false,
    /** 直近のドラッグで指が動いた総量。クリックと区別するために使う。 */
    travel: 0,
  });
  const presentedRef = useRef<number | null>(null);
  const transitionRef = useRef<Transition | null>(null);
  const focusRef = useRef(0);
  const reportedRef = useRef(activeIndex);

  const activateRadius = textureActivateRadius(compact);
  const releaseRadius = textureReleaseRadius(compact);
  const cullRadius = visibleRadius(compact);
  const [textureWindow, setTextureWindow] = useState<[number, number]>([0, activateRadius]);
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  // 表紙面を描く本。3D 側の実状（いま表に出ている本と、入れ替え中の
  // 2冊）だけを見る。React の activeIndex から作ると、素早く2回送った
  // ときに「まだ正面を向いている本」が対象から外れ、表紙の絵だけが
  // 消えて布地の板が回るのが見えてしまう。
  const [frontIndices, setFrontIndices] = useState<number[]>([]);

  const register = useCallback((index: number, group: THREE.Group | null) => {
    if (group) {
      contentRefs.current.set(index, group);
    } else {
      contentRefs.current.delete(index);
    }
  }, []);

  const setTarget = useCallback(
    (next: number) => {
      const scroll = scrollRef.current;
      scroll.target = clamp(next, 0, lastIndex);
      scroll.lastInputAt = performance.now();
    },
    [lastIndex]
  );

  useEffect(() => {
    controlsRef.current = {
      beginDrag: () => {
        scrollRef.current.dragging = true;
        scrollRef.current.travel = 0;
        scrollRef.current.lastInputAt = performance.now();
      },
      dragBy: (pixels, viewportWidth) => {
        // 画面幅に対する割合で送る。狭い画面ほど1冊分の移動量が短くなる。
        const perIndex = Math.max(96, viewportWidth * 0.1);
        scrollRef.current.travel += Math.abs(pixels);
        setTarget(scrollRef.current.target - pixels / perIndex);
      },
      endDrag: () => {
        scrollRef.current.dragging = false;
        scrollRef.current.lastInputAt = performance.now();
      },
      wheelBy: (delta) => setTarget(scrollRef.current.target + delta * 0.0026),
      browseBy: (step) => setTarget(Math.round(scrollRef.current.target) + step),
      browseTo: (index) => setTarget(index),
    };
    return () => {
      controlsRef.current = null;
    };
  }, [controlsRef, setTarget]);

  // 本の冊数が変わったら位置を作り直す。棚から1冊外したときに、
  // 進行中のアニメーションが消えた本を指したままにならないようにする。
  useEffect(() => {
    scrollRef.current.value = clamp(scrollRef.current.value, 0, lastIndex);
    scrollRef.current.target = clamp(scrollRef.current.target, 0, lastIndex);
    transitionRef.current = null;
    if (presentedRef.current !== null) {
      presentedRef.current = Math.min(presentedRef.current, lastIndex);
    }
  }, [lastIndex]);

  const focusGeometry = compact ? COMPACT_FOCUS : DESKTOP_FOCUS;

  const advanceTransition = useCallback(
    (delta: number) => {
      const transition = transitionRef.current;
      if (!transition) {
        return;
      }

      let remaining = delta;
      // 1フレームで複数フェーズをまたぐことがある（タブ復帰直後など）。
      while (remaining > 0 && transitionRef.current) {
        const phase = BROWSE_PHASE_ORDER[transition.phaseIndex];
        const actor = BROWSE_PHASE_ORDER.indexOf(phase) <= BROWSE_PHASE_ORDER.indexOf("stow")
          ? transition.from
          : transition.to;

        if (actor === null) {
          transition.phaseIndex += 1;
          transition.progress = 0;
          if (transition.phaseIndex >= BROWSE_PHASE_ORDER.length) {
            presentedRef.current = transition.to;
            transitionRef.current = null;
          }
          continue;
        }

        const duration = browsePhaseDuration(phase, reducedMotion);
        const step = Math.min(remaining, duration * (1 - transition.progress));
        transition.progress += step / duration;
        remaining -= step;

        if (transition.progress >= 1 - 1e-6) {
          transition.phaseIndex += 1;
          transition.progress = 0;
          if (transition.phaseIndex >= BROWSE_PHASE_ORDER.length) {
            presentedRef.current = transition.to;
            transitionRef.current = null;
          }
        }
      }
    },
    [reducedMotion]
  );

  const poseFor = useCallback(
    (index: number): BookPose => {
      const transition = transitionRef.current;
      if (transition) {
        const phase = BROWSE_PHASE_ORDER[transition.phaseIndex] as ActiveBrowsePhase;
        if (index === transition.from) {
          return browseMotionPose("outgoing", phase, transition.progress, layout.rotationLaneZ);
        }
        if (index === transition.to) {
          return browseMotionPose("incoming", phase, transition.progress, layout.rotationLaneZ);
        }
        return SHELVED_POSE;
      }

      if (index !== presentedRef.current) {
        return SHELVED_POSE;
      }
      return focusRef.current > 0
        ? focusedPose(focusRef.current, focusGeometry)
        : PRESENTED_POSE;
    },
    [focusGeometry, layout.rotationLaneZ]
  );

  useFrame((_state, rawDelta) => {
    const delta = Math.min(rawDelta, 0.05);
    const scroll = scrollRef.current;
    const now = performance.now();

    // 1. 指を離してしばらくしたら、いちばん近い本にそっと吸い付く。
    if (!scroll.dragging && now - scroll.lastInputAt > 140) {
      scroll.target = damp(scroll.target, Math.round(scroll.target), reducedMotion ? 20 : 9, delta);
      if (Math.abs(scroll.target - Math.round(scroll.target)) < 0.002) {
        scroll.target = Math.round(scroll.target);
      }
    }
    scroll.value = damp(scroll.value, scroll.target, reducedMotion ? 22 : 11, delta);

    if (shelfGroupRef.current) {
      // 広い画面では棚全体を少し右へ寄せる。表に出ている本が画面の
      // 真ん中に来ると、左下に置いた書名と重なって両方読みにくくなる。
      shelfGroupRef.current.position.x =
        -xAtIndex(layout.slots, scroll.value) + (compact ? 0 : 0.95);
    }

    // 2. 止まったと判断できたときだけ、1冊を引き出す。
    //    スクロール中に引き出すと、動く棚の中で本が泳いで見える。
    const settled =
      !scroll.dragging &&
      Math.abs(scroll.target - Math.round(scroll.target)) < 1e-6 &&
      Math.abs(scroll.value - scroll.target) < 0.006;
    const desired = settled ? clamp(Math.round(scroll.target), 0, lastIndex) : null;

    if (!transitionRef.current && desired !== presentedRef.current) {
      transitionRef.current = {
        from: presentedRef.current,
        to: desired,
        phaseIndex: 0,
        progress: 0,
      };
    }
    advanceTransition(delta);

    // 3. 引き寄せ。表に出ている本がないときは戻す。
    const wantFocus = focused && presentedRef.current !== null && !transitionRef.current;
    const focusStep = delta / focusDuration(wantFocus ? "in" : "out", reducedMotion);
    focusRef.current = clamp(focusRef.current + (wantFocus ? focusStep : -focusStep), 0, 1);

    // 4. 各本の姿勢を書き込む。React の再レンダリングは挟まない。
    for (const slot of layout.slots) {
      const group = contentRefs.current.get(slot.index);
      if (!group) {
        continue;
      }

      const active =
        slot.index === presentedRef.current ||
        slot.index === transitionRef.current?.from ||
        slot.index === transitionRef.current?.to;
      const visible = active || Math.abs(slot.index - scroll.value) < cullRadius;
      group.visible = visible;
      if (!visible) {
        continue;
      }

      const pose = poseFor(slot.index);
      const hovering = hoverIndex === slot.index && slot.index !== presentedRef.current;
      group.position.set(pose.x, hovering && !reducedMotion ? 0.03 : 0, pose.z);
      group.rotation.y = pose.yaw;
      group.scale.setScalar(pose.scale);
    }

    // 5. どこを見せたいかを CameraRig へ伝える（カメラ自体は触らない）。
    const presented = presentedRef.current;
    const presentedSlot = presented !== null ? layout.slots[presented] : null;
    stage.focusProgress = focusRef.current;
    if (presentedSlot) {
      const pose = poseFor(presented as number);
      stage.focusPosition.set(
        (shelfGroupRef.current?.position.x ?? 0) + presentedSlot.x + pose.x,
        SHELF_TOP + presentedSlot.height * 0.5,
        pose.z
      );
    }

    // 6. テクスチャを用意する範囲。往復を避けるためヒステリシスを入れる。
    //    ここは毎フレーム通るので、値が本当に変わったときしか setState
    //    しないこと。新しい配列を毎回渡すと 60fps で React が再レンダリング
    //    され、3Dの木構造ごと作り直されて一気に重くなる。
    const center = Math.round(scroll.value);
    const [low, high] = textureWindow;
    let nextLow = Math.min(low, Math.max(0, center - activateRadius));
    let nextHigh = Math.max(high, Math.min(lastIndex, center + activateRadius));
    if (nextHigh - nextLow > releaseRadius * 2) {
      nextLow = Math.max(0, center - releaseRadius);
      nextHigh = Math.min(lastIndex, center + releaseRadius);
    }
    if (nextLow !== low || nextHigh !== high) {
      setTextureWindow([nextLow, nextHigh]);
    }

    // 7. 表紙面を描く対象。入れ替え中は出入りする2冊、それ以外は
    //    表に出ている1冊。切り替わったときだけ React に伝える。
    const transition = transitionRef.current;
    const wantFront = (
      transition ? [transition.from, transition.to] : [presentedRef.current]
    ).filter((index): index is number => index !== null);
    if (
      wantFront.length !== frontIndices.length ||
      wantFront.some((index, position) => index !== frontIndices[position])
    ) {
      setFrontIndices(wantFront);
    }

    // 8. 見出しの更新。値が変わったときだけ React に伝える。
    const reportable = clamp(Math.round(scroll.target), 0, lastIndex);
    if (reportable !== reportedRef.current) {
      reportedRef.current = reportable;
      onActiveIndexChange(reportable);
    }
  });

  // React 側で選択が変わったら棚も追従させる。ドラッグ由来の変化は
  // すでに一致しているので何も起きない。
  useEffect(() => {
    if (Math.round(scrollRef.current.target) !== activeIndex) {
      setTarget(activeIndex);
    }
  }, [activeIndex, setTarget]);

  const handleSelect = useCallback(
    (index: number) => {
      // 棚を送っただけの指離しをクリックと解釈しない。travel は
      // 次の beginDrag まで残るので、ここで判定できる。
      if (scrollRef.current.travel > 8) {
        return;
      }
      if (index === presentedRef.current && !transitionRef.current) {
        onOpen(index);
        return;
      }
      setTarget(index);
    },
    [onOpen, setTarget]
  );

  return (
    <>
      <ShelfFog />
      <ShelfLights compact={compact} />
      <group visible={!hidden}>
        <ShelfBackdrop />
        <group ref={shelfGroupRef}>
          <ShelfStage
            boardWidth={layout.boardWidth}
            boardCenterX={layout.boardCenterX}
            visible
          />
          {layout.slots.map((slot) => (
            <BookSlot
              key={slot.id}
              book={books[slot.index]}
              slot={slot}
              brandLabel={brandLabel}
              texturesEnabled={slot.index >= textureWindow[0] && slot.index <= textureWindow[1]}
              highlighted={slot.index === activeIndex}
              // 棚に差さっている本の表紙は真横を向いていて実質見えない。
              // 表に出ている本と、いま棚へ戻る途中の本だけ描く。
              showFront={frontIndices.includes(slot.index)}
              onSelect={() => handleSelect(slot.index)}
              onHover={(hovering) =>
                setHoverIndex((current) =>
                  hovering ? slot.index : current === slot.index ? null : current
                )
              }
              register={register}
            />
          ))}
        </group>
      </group>
    </>
  );
}
