"use client";

import { useEffect, useRef, type MutableRefObject, type RefObject } from "react";
import styles from "./shelfArchive.module.css";

type CursorState = "default" | "open" | "spine" | "btn";

interface Props {
  rootRef: RefObject<HTMLElement | null>;
  coverHotRef: MutableRefObject<boolean>;
  reducedMotion: boolean;
  /** 詳細シートを開いている間は出さない。 */
  disabled: boolean;
  label: string;
  /** Small second line under the label (Japanese only); omitted when absent. */
  subLabel?: string;
}

const FINE_POINTER = "(pointer: fine) and (hover: hover)";

/**
 * 棚の上だけで使う円いカーソル。表紙の上では「ひらく」と大きく、背表紙の上では
 * 小さく、ボタンの上ではさらに小さくなる。マウスがある環境だけで動き、
 * 棚の外ではふつうのカーソルに戻る。
 */
export default function ArcCursor({ rootRef, coverHotRef, reducedMotion, disabled, label, subLabel }: Props) {
  const cursorRef = useRef<HTMLDivElement>(null);
  const reducedRef = useRef(reducedMotion);
  reducedRef.current = reducedMotion;

  useEffect(() => {
    const root = rootRef.current;
    const cursor = cursorRef.current;
    if (!root || !cursor || disabled || typeof window.matchMedia !== "function") {
      return;
    }
    if (!window.matchMedia(FINE_POINTER).matches) {
      return;
    }

    root.dataset.cursor = "on";
    const target = { x: 0, y: 0 };
    const client = { x: 0, y: 0 };
    const position = { x: 0, y: 0 };
    let hoverTarget: Element | null = null;
    let visible = false;
    let frameId = 0;
    let last = 0;
    let state: CursorState = "default";

    const resolveState = (): CursorState => {
      if (hoverTarget?.closest("button, a, [role='slider']")) {
        return "btn";
      }
      if (coverHotRef.current) {
        return "open";
      }
      if (hoverTarget?.closest("[data-tape]")) {
        return "spine";
      }
      return "default";
    };

    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const ease = reducedRef.current ? 1 : 1 - Math.exp(-16 * dt);
      position.x += (target.x - position.x) * ease;
      position.y += (target.y - position.y) * ease;
      cursor.style.transform = `translate3d(${position.x.toFixed(1)}px, ${position.y.toFixed(1)}px, 0)`;
      const next = resolveState();
      if (next !== state) {
        state = next;
        cursor.dataset.state = next;
      }
      if (visible) {
        frameId = requestAnimationFrame(frame);
      }
    };

    const onMove = (event: PointerEvent) => {
      if (event.pointerType !== "mouse") {
        return;
      }
      client.x = event.clientX;
      client.y = event.clientY;
      const rect = root.getBoundingClientRect();
      target.x = client.x - rect.left;
      target.y = client.y - rect.top;
      hoverTarget = event.target instanceof Element ? event.target : null;
      if (!visible) {
        visible = true;
        position.x = target.x;
        position.y = target.y;
        cursor.dataset.visible = "true";
        last = performance.now();
        frameId = requestAnimationFrame(frame);
      }
    };

    const onLeave = () => {
      visible = false;
      hoverTarget = null;
      cursor.dataset.visible = "false";
      cancelAnimationFrame(frameId);
    };

    // ホイールでページをスクロールしても pointermove は来ない。円は棚の中に
    // 置いてあるので、そのままだと中身と一緒に流れ、本物のカーソル（cursor: none
    // で見えない）とずれる。最後のポインタ位置から置き直し、棚の外へ出たら隠す。
    const onScroll = () => {
      if (!visible) {
        return;
      }
      const rect = root.getBoundingClientRect();
      if (client.y < rect.top || client.y > rect.bottom || client.x < rect.left || client.x > rect.right) {
        onLeave();
        return;
      }
      target.x = client.x - rect.left;
      target.y = client.y - rect.top;
      position.x = target.x;
      position.y = target.y;
      hoverTarget = document.elementFromPoint(client.x, client.y);
    };

    root.addEventListener("pointermove", onMove, { passive: true });
    root.addEventListener("pointerleave", onLeave);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      root.removeEventListener("pointermove", onMove);
      root.removeEventListener("pointerleave", onLeave);
      window.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(frameId);
      cursor.dataset.visible = "false";
      delete root.dataset.cursor;
    };
  }, [coverHotRef, disabled, rootRef]);

  return (
    <div ref={cursorRef} className={styles.cursor} data-visible="false" data-state="default" aria-hidden="true">
      <span className={styles.cursorRing} />
      <span className={styles.cursorDot} />
      <span className={styles.cursorLabel}>
        <span>{label}</span>
        {subLabel ? <span>{subLabel}</span> : null}
      </span>
    </div>
  );
}
