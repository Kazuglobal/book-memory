"use client";

import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  type KeyboardEventHandler,
  type MutableRefObject,
} from "react";
import {
  ARC_FILLER_SLOTS,
  DRAG_OVERSHOOT,
  arcMetrics,
  buildScreenTable,
  clampTarget,
  isOnCover,
  springStep,
  tapePose,
  type ArcMetrics,
  type ScreenTable,
} from "@/lib/shelfArc/geometry";
import ArcTape, { type TapeElements } from "./ArcTape";
import styles from "./shelfArchive.module.css";
import type { ArchiveBook } from "./types";

export interface ArcStageHandle {
  /** その本へ棚を送る（範囲外は端に収める）。 */
  goTo(index: number): void;
  step(delta: number): void;
  /** 正面を向いた表紙の、画面上の矩形。 */
  coverRect(): DOMRect | null;
  focus(): void;
}

export interface ArcFrame {
  /** 棚の現在位置（冊、小数） */
  position: number;
  /** 目標（冊） */
  target: number;
}

interface Props {
  books: readonly ArchiveBook[];
  initialIndex: number;
  reducedMotion: boolean;
  /** 詳細シートを開いている間は、傾き・持ち上げ・表紙ボタンを止める。 */
  paused: boolean;
  label: string;
  brand: string;
  anonymous: string;
  /** ポインタが「開ける表紙」の上にあるか（カーソルが読む）。 */
  coverHotRef: MutableRefObject<boolean>;
  onActiveChange(index: number, direction: number): void;
  onOpen(index: number): void;
  /** 毎フレーム呼ぶ。React の state は動かさず、DOM を直接書く用途だけに使う。 */
  onFrame(frame: ArcFrame): void;
  /** 利用者がドラッグ・ホイール・クリックで棚を操作したとき（自動送りを止める用）。 */
  onUserInteract?(): void;
  onKeyDown: KeyboardEventHandler<HTMLDivElement>;
}

interface Runtime {
  s: number;
  target: number;
  active: number;
  dragging: boolean;
  tiltX: number;
  tiltY: number;
  hover: number | null;
  lifts: Map<number, number>;
  pointer: { x: number; y: number; inside: boolean };
  metrics: ArcMetrics | null;
  table: ScreenTable | null;
  running: boolean;
  frameId: number;
  last: number;
  onScreen: boolean;
  ready: boolean;
}

const MOTION_EPSILON = 1e-4;

function isInteractive(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest("button, a, input, [role='slider']") !== null;
}

/**
 * 曲面の棚そのもの。本の位置は React の state ではなく requestAnimationFrame の
 * ループが DOM に直接書く（毎フレーム数十冊を再レンダリングしない）。
 * 動くものが無くなればループは止まり、入力があったときだけ再開する。
 */
const ArcStage = forwardRef<ArcStageHandle, Props>(function ArcStage(
  {
    books,
    initialIndex,
    reducedMotion,
    paused,
    label,
    brand,
    anonymous,
    coverHotRef,
    onActiveChange,
    onOpen,
    onFrame,
    onUserInteract,
    onKeyDown,
  },
  ref
) {
  const shelfRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const probeRef = useRef<HTMLDivElement>(null);
  const elementsRef = useRef(new Map<number, TapeElements>());
  const count = books.length;

  const runtime = useRef<Runtime>({
    s: initialIndex,
    target: initialIndex,
    active: initialIndex,
    dragging: false,
    tiltX: 0,
    tiltY: 0,
    hover: null,
    lifts: new Map(),
    pointer: { x: 0, y: 0, inside: false },
    metrics: null,
    table: null,
    running: false,
    frameId: 0,
    last: 0,
    onScreen: true,
    ready: false,
  });

  // 最新の props をループから読むための箱。ループを作り直さずに済む。
  const latest = useRef({ count, reducedMotion, paused, onActiveChange, onOpen, onFrame, onUserInteract });
  latest.current = { count, reducedMotion, paused, onActiveChange, onOpen, onFrame, onUserInteract };

  const register = useCallback((slot: number, elements: TapeElements | null) => {
    if (elements) {
      elementsRef.current.set(slot, elements);
    } else {
      elementsRef.current.delete(slot);
    }
  }, []);

  const writePoses = useCallback(() => {
    const rt = runtime.current;
    const m = rt.metrics;
    const table = rt.table;
    if (!m || !table) {
      return;
    }
    for (const [slot, el] of elementsRef.current) {
      const r = slot - rt.s;
      const pose = tapePose(r, m, table, {
        lift: rt.lifts.get(slot) ?? 0,
        tiltX: rt.tiltX,
        tiltY: rt.tiltY,
      });
      if (!pose.visible) {
        if (el.tape.dataset.hidden !== "true") {
          el.tape.dataset.hidden = "true";
        }
        continue;
      }
      if (el.tape.dataset.hidden !== "false") {
        el.tape.dataset.hidden = "false";
      }
      el.tape.style.transform = `translate3d(${pose.x.toFixed(2)}px, ${pose.y.toFixed(2)}px, ${pose.z.toFixed(2)}px) rotateX(${pose.rotateX.toFixed(3)}deg) rotateY(${pose.rotateY.toFixed(3)}deg)`;
      el.tape.style.zIndex = String(pose.zIndex);
      el.spine.style.setProperty("--shade", pose.spineShade.toFixed(3));
      el.cover.style.setProperty("--shade", pose.coverShade.toFixed(3));
      el.back.style.setProperty("--shade", pose.coverShade.toFixed(3));
    }
    if (!rt.ready && stageRef.current) {
      rt.ready = true;
      stageRef.current.dataset.ready = "true";
    }
  }, []);

  const frame = useCallback(
    (now: number) => {
      const rt = runtime.current;
      const { count: n, reducedMotion: reduced, paused: isPaused } = latest.current;
      const dt = Math.min(0.05, Math.max(0, (now - rt.last) / 1000));
      rt.last = now;

      // 1. 位置をばねで目標へ
      rt.s = reduced ? rt.target : springStep(rt.s, rt.target, dt, rt.dragging);
      if (Math.abs(rt.target - rt.s) < MOTION_EPSILON) {
        rt.s = rt.target;
      }

      // 2. いま正面にある本
      const active = Math.min(Math.max(0, n - 1), Math.max(0, Math.round(rt.s)));
      if (active !== rt.active && n > 0) {
        const direction = Math.sign(rt.target - rt.s) || Math.sign(active - rt.active);
        rt.active = active;
        latest.current.onActiveChange(active, direction);
      }

      // 3. 表紙の傾き（ポインタを追う）
      const m = rt.metrics;
      const shelf = shelfRef.current;
      let tiltYTarget = 0;
      let tiltXTarget = 0;
      let hot = false;
      if (m && shelf && rt.pointer.inside && !isPaused && !reduced) {
        const rect = shelf.getBoundingClientRect();
        const centre = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
        const settled = Math.abs(rt.target - rt.s) < 0.3;
        hot = settled && n > 0 && isOnCover(rt.pointer, centre, m);
        if (hot) {
          tiltYTarget = ((rt.pointer.x - centre.x) / (m.cover * 0.55)) * 8;
          tiltXTarget = (-(rt.pointer.y - centre.y) / (m.height / 2)) * 5;
        } else {
          tiltYTarget = ((rt.pointer.x - centre.x) / Math.max(1, rect.width)) * 4;
        }
      }
      coverHotRef.current = hot;
      const tiltEase = reduced ? 1 : 1 - Math.exp(-7 * dt);
      rt.tiltX += (tiltXTarget - rt.tiltX) * tiltEase;
      rt.tiltY += (tiltYTarget - rt.tiltY) * tiltEase;
      let moving =
        Math.abs(tiltXTarget - rt.tiltX) > 0.01 || Math.abs(tiltYTarget - rt.tiltY) > 0.01;

      // 4. ホバーした背表紙を持ち上げる
      const liftEase = reduced ? 1 : 1 - Math.exp(-12 * dt);
      const hovered = rt.hover;
      const liftSlots = new Set(rt.lifts.keys());
      if (hovered !== null && !isPaused) {
        liftSlots.add(hovered);
      }
      for (const slot of liftSlots) {
        const want = !isPaused && slot === hovered && Math.abs(slot - rt.s) > 0.5 ? 1 : 0;
        const current = rt.lifts.get(slot) ?? 0;
        const next = current + (want - current) * liftEase;
        if (Math.abs(want - next) < 0.002) {
          if (want === 0) {
            rt.lifts.delete(slot);
          } else {
            rt.lifts.set(slot, 1);
          }
        } else {
          rt.lifts.set(slot, next);
          moving = true;
        }
      }

      writePoses();
      latest.current.onFrame({ position: rt.s, target: rt.target });

      moving = moving || rt.dragging || Math.abs(rt.target - rt.s) > MOTION_EPSILON;
      if (moving && rt.onScreen) {
        rt.frameId = requestAnimationFrame(frame);
      } else {
        rt.running = false;
      }
    },
    [coverHotRef, writePoses]
  );

  const kick = useCallback(() => {
    const rt = runtime.current;
    if (rt.running || !rt.onScreen || typeof requestAnimationFrame === "undefined") {
      return;
    }
    rt.running = true;
    rt.last = performance.now();
    rt.frameId = requestAnimationFrame(frame);
  }, [frame]);

  const setTarget = useCallback(
    (target: number) => {
      runtime.current.target = clampTarget(target, latest.current.count);
      kick();
    },
    [kick]
  );

  useImperativeHandle(
    ref,
    () => ({
      goTo: (index: number) => setTarget(index),
      step: (delta: number) => setTarget(Math.round(runtime.current.target) + delta),
      coverRect: () => {
        const el = elementsRef.current.get(runtime.current.active);
        return el ? el.cover.getBoundingClientRect() : null;
      },
      focus: () => shelfRef.current?.focus({ preventScroll: true }),
    }),
    [setTarget]
  );

  // 寸法: 物差しの高さ（--H）から測り直す。
  useEffect(() => {
    const probe = probeRef.current;
    const shelf = shelfRef.current;
    if (!probe || !shelf) {
      return;
    }
    const measure = () => {
      const height = probe.getBoundingClientRect().height;
      if (!(height > 0)) {
        return;
      }
      const compact =
        (shelf.clientWidth > 0 && shelf.clientWidth < 768) ||
        (typeof window.matchMedia === "function" && window.matchMedia("(max-width: 767px)").matches);
      const metrics = arcMetrics(height, compact);
      runtime.current.metrics = metrics;
      runtime.current.table = buildScreenTable(metrics.falloff);
      writePoses();
      latest.current.onFrame({ position: runtime.current.s, target: runtime.current.target });
      kick();
    };
    measure();
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", measure);
      return () => window.removeEventListener("resize", measure);
    }
    const observer = new ResizeObserver(measure);
    observer.observe(shelf);
    return () => observer.disconnect();
  }, [kick, writePoses]);

  // 画面外ではループを止める（棚の下の文章を読んでいる間、回し続けない）。
  useEffect(() => {
    const shelf = shelfRef.current;
    if (!shelf || typeof IntersectionObserver === "undefined") {
      return;
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        runtime.current.onScreen = entry.isIntersecting;
        if (entry.isIntersecting) {
          kick();
        }
      },
      { rootMargin: "80px" }
    );
    observer.observe(shelf);
    return () => observer.disconnect();
  }, [kick]);

  useEffect(() => {
    const rt = runtime.current;
    return () => {
      cancelAnimationFrame(rt.frameId);
      rt.running = false;
    };
  }, []);

  // 本の並びが変わったとき（除名で減った／LP でクラスを切り替えた）に配置を揃え直す。
  const bookIdsKey = books.map((book) => book.id).join("|");
  const previousIdsRef = useRef<string[]>(books.map((book) => book.id));
  useEffect(() => {
    const rt = runtime.current;
    const ids = bookIdsKey ? bookIdsKey.split("|") : [];
    const prevSet = new Set(previousIdsRef.current);
    const replaced = previousIdsRef.current.length > 0 && ids.length > 0 && !ids.some((id) => prevSet.has(id));
    previousIdsRef.current = ids;

    if (replaced) {
      const center = Math.min(Math.max(0, count - 1), Math.max(0, initialIndex));
      rt.s = center;
      rt.target = center;
      rt.active = center;
      rt.lifts.clear();
      rt.hover = null;
    } else {
      rt.target = clampTarget(Math.round(rt.target), count);
      rt.active = Math.min(rt.active, Math.max(0, count - 1));
    }
    writePoses();
    latest.current.onFrame({ position: rt.s, target: rt.target });
    kick();
  }, [bookIdsKey, count, initialIndex, kick, writePoses]);

  // 詳細シートの開閉で傾き・持ち上げを戻す。
  useEffect(() => {
    kick();
  }, [paused, kick]);

  // --- 入力 -------------------------------------------------------------
  const drag = useRef({ id: -1, startX: 0, startTarget: 0, moved: false });
  const suppressClick = useRef(false);
  const wheelTimer = useRef<number | undefined>(undefined);

  useEffect(() => {
    const onMove = (event: PointerEvent) => {
      const rt = runtime.current;
      const root = shelfRef.current?.parentElement;
      if (root) {
        const rect = root.getBoundingClientRect();
        rt.pointer = {
          x: event.clientX,
          y: event.clientY,
          inside:
            event.pointerType === "mouse" &&
            event.clientX >= rect.left &&
            event.clientX <= rect.right &&
            event.clientY >= rect.top &&
            event.clientY <= rect.bottom,
        };
      }
      const d = drag.current;
      if (d.id === event.pointerId && rt.metrics) {
        const dx = event.clientX - d.startX;
        if (!d.moved && Math.abs(dx) > 5) {
          d.moved = true;
          rt.dragging = true;
          latest.current.onUserInteract?.();
        }
        if (d.moved) {
          rt.target = clampTarget(
            d.startTarget - dx / (rt.metrics.spine + rt.metrics.gap),
            latest.current.count,
            DRAG_OVERSHOOT
          );
        }
      }
      kick();
    };
    const onUp = (event: PointerEvent) => {
      const d = drag.current;
      if (d.id !== event.pointerId) {
        return;
      }
      const rt = runtime.current;
      if (d.moved) {
        rt.target = clampTarget(Math.round(rt.target), latest.current.count);
        // このドラッグの直後に来る click は「本を押した」ではない。
        suppressClick.current = true;
        window.setTimeout(() => {
          suppressClick.current = false;
        }, 0);
      }
      rt.dragging = false;
      drag.current = { id: -1, startX: 0, startTarget: 0, moved: false };
      kick();
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
  }, [kick]);

  // 横方向のホイール／トラックパッドだけを棚送りに使う。縦まで奪うと、
  // 棚の上にポインタがある間ページを下へスクロールできなくなる。
  useEffect(() => {
    const shelf = shelfRef.current;
    if (!shelf) {
      return;
    }
    const onWheel = (event: WheelEvent) => {
      const rt = runtime.current;
      if (latest.current.paused || !rt.metrics) {
        return;
      }
      if (Math.abs(event.deltaX) <= Math.abs(event.deltaY) || Math.abs(event.deltaX) < 1) {
        return;
      }
      event.preventDefault();
      latest.current.onUserInteract?.();
      rt.target = clampTarget(
        rt.target + (event.deltaX / (rt.metrics.spine + rt.metrics.gap)) * 0.5,
        latest.current.count,
        DRAG_OVERSHOOT
      );
      window.clearTimeout(wheelTimer.current);
      wheelTimer.current = window.setTimeout(() => {
        runtime.current.target = clampTarget(Math.round(runtime.current.target), latest.current.count);
        kick();
      }, 160);
      kick();
    };
    shelf.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      shelf.removeEventListener("wheel", onWheel);
      window.clearTimeout(wheelTimer.current);
    };
  }, [kick]);

  // ポインタキャプチャは使わない。キャプチャすると click の発火先が変わり、
  // 棚の上に重ねたボタンが押せなくなる（3D本棚で実際に起きた）。
  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || isInteractive(event.target)) {
      return;
    }
    drag.current = {
      id: event.pointerId,
      startX: event.clientX,
      startTarget: runtime.current.target,
      moved: false,
    };
  };

  const slotOf = (target: EventTarget | null): number | null => {
    if (!(target instanceof Element)) {
      return null;
    }
    const tape = target.closest<HTMLElement>("[data-slot]");
    if (!tape) {
      return null;
    }
    const slot = Number(tape.dataset.slot);
    return Number.isFinite(slot) ? slot : null;
  };

  /** 止まっている正面の表紙の、画面上の矩形の中か。 */
  const isOnActiveCover = (clientX: number, clientY: number): boolean => {
    const rt = runtime.current;
    if (Math.abs(rt.target - rt.s) >= 0.3 || rt.active < 0 || rt.active >= latest.current.count) {
      return false;
    }
    const cover = elementsRef.current.get(rt.active)?.cover;
    if (!cover) {
      return false;
    }
    const rect = cover.getBoundingClientRect();
    return (
      rect.width > 0 &&
      clientX >= rect.left &&
      clientX <= rect.right &&
      clientY >= rect.top &&
      clientY <= rect.bottom
    );
  };

  const handleClick = (event: React.MouseEvent<HTMLDivElement>) => {
    if (suppressClick.current) {
      return;
    }
    const rt = runtime.current;
    const slot = slotOf(event.target);
    if (slot === null) {
      // 3D で回した面は、ブラウザによって当たり判定に乗らないことがある
      // （Chromium では overflow 付きの面で実際に起きた）。押されたのが棚そのもの
      // でも、位置が正面の表紙の上なら表紙を押したことにする。
      if (isOnActiveCover(event.clientX, event.clientY)) {
        latest.current.onUserInteract?.();
        latest.current.onOpen(rt.active);
      }
      return;
    }
    latest.current.onUserInteract?.();
    const settled = Math.abs(rt.target - rt.s) < 0.3;
    if (slot === rt.active && settled && slot >= 0 && slot < latest.current.count) {
      latest.current.onOpen(slot);
      return;
    }
    setTarget(slot);
  };

  const handlePointerOver = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.pointerType !== "mouse") {
      return;
    }
    const slot = slotOf(event.target);
    const rt = runtime.current;
    if (slot !== rt.hover) {
      rt.hover = slot;
      kick();
    }
  };

  const handlePointerLeave = () => {
    runtime.current.hover = null;
    runtime.current.pointer = { ...runtime.current.pointer, inside: false };
    kick();
  };

  const slots: number[] = [];
  for (let slot = -ARC_FILLER_SLOTS; slot < count + ARC_FILLER_SLOTS; slot += 1) {
    slots.push(slot);
  }

  return (
    <div
      ref={shelfRef}
      className={styles.shelf}
      role="group"
      aria-label={label}
      tabIndex={0}
      onKeyDown={onKeyDown}
      onPointerDown={handlePointerDown}
      onClick={handleClick}
      onPointerOver={handlePointerOver}
      onPointerLeave={handlePointerLeave}
      data-testid="shelf-archive-stage"
    >
      <div ref={probeRef} className={styles.probe} aria-hidden="true" />
      <div ref={stageRef} className={styles.stage} data-ready="false" aria-hidden="true">
        {slots.map((slot) => (
          <ArcTape
            key={slot >= 0 && slot < count ? books[slot].id : `filler:${slot}`}
            slot={slot}
            book={slot >= 0 && slot < count ? books[slot] : null}
            brand={brand}
            anonymous={anonymous}
            register={register}
          />
        ))}
      </div>
    </div>
  );
});

export default ArcStage;
