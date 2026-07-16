"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { ViewerTurnSpec } from "@/lib/bookLayout";

export interface TurnMotionConfig {
  /** -1 rotates the leaf to the left (forward / cover-open), +1 to the right. */
  direction: -1 | 1;
  /** Number of mesh segments the leaf is split into (1 = rigid board). */
  segments: number;
  /** Peak extra curvature across the whole leaf, in degrees. */
  bendMaxDeg: number;
  /** Peak lift of the leaf off the page surface, in pixels. */
  liftPx: number;
  /** Cover turns fade out at the end instead of landing on the page. */
  fade: boolean;
  durationMs: number;
}

export interface ActiveTurn {
  spec: ViewerTurnSpec;
  config: TurnMotionConfig;
}

interface UseTurnMotionOptions {
  onCommit: (spec: ViewerTurnSpec) => void;
  onCancel?: (spec: ViewerTurnSpec) => void;
}

/**
 * Motion config per turn kind. Hardcovers are rigid boards (single segment,
 * no bend); paper pages get a segmented mesh that bows while turning.
 */
export function getTurnMotionConfig(
  spec: ViewerTurnSpec,
  isMobile: boolean
): TurnMotionConfig {
  const isCover = spec.kind === "cover-open" || spec.kind === "cover-close";
  const direction =
    spec.kind === "forward" || spec.kind === "cover-open" ? -1 : 1;

  return {
    direction,
    segments: isCover ? 1 : isMobile ? 4 : 6,
    bendMaxDeg: isCover ? 0 : isMobile ? 12 : 18,
    liftPx: isCover ? 26 : isMobile ? 22 : 38,
    fade: isCover,
    durationMs: isCover ? 1050 : 950,
  };
}

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

/**
 * Drives every page turn (button clicks, swipes and pointer drags) through
 * one requestAnimationFrame loop. Per-frame values are written straight to
 * CSS custom properties on the overlay element, so React only re-renders on
 * mount/unmount of a turn — never per frame.
 */
export function useTurnMotion({ onCommit, onCancel }: UseTurnMotionOptions) {
  const [active, setActive] = useState<ActiveTurn | null>(null);
  const activeRef = useRef<ActiveTurn | null>(null);
  const nodeRef = useRef<HTMLDivElement | null>(null);
  const frameRef = useRef<number | null>(null);
  const progressRef = useRef(0);
  const velocityRef = useRef({ progress: 0, time: 0, perSecond: 0 });

  const stopFrame = useCallback(() => {
    if (frameRef.current !== null) {
      cancelAnimationFrame(frameRef.current);
      frameRef.current = null;
    }
  }, []);

  useEffect(() => stopFrame, [stopFrame]);

  const applyProgress = useCallback((progress: number) => {
    progressRef.current = progress;
    const turn = activeRef.current;
    const node = nodeRef.current;
    if (!turn || !node) return;

    const { direction, segments, bendMaxDeg, liftPx, fade } = turn.config;
    const arc = Math.sin(Math.PI * progress);
    const signedAngle = direction * 180 * progress;
    const joints = Math.max(segments - 1, 0);
    const jointDeg = joints > 0 ? (direction * bendMaxDeg * arc) / joints : 0;

    node.style.setProperty("--turn-angle", `${signedAngle}deg`);
    node.style.setProperty("--turn-joint", `${jointDeg}deg`);
    node.style.setProperty("--turn-lift", `${liftPx * arc}px`);
    node.style.setProperty("--turn-glow", `${arc}`);
    node.style.setProperty("--turn-shade", `${arc}`);
    node.style.setProperty(
      "--turn-fade",
      fade && progress > 0.72 ? `${1 - (progress - 0.72) / 0.28}` : "1"
    );
    node.classList.toggle(
      "page-turn-overlay--flipped",
      Math.abs(signedAngle) >= 90
    );
  }, []);

  const finish = useCallback(
    (committed: boolean) => {
      stopFrame();
      const turn = activeRef.current;
      activeRef.current = null;
      setActive(null);
      progressRef.current = 0;
      if (!turn) return;
      if (committed) {
        onCommit(turn.spec);
      } else {
        onCancel?.(turn.spec);
      }
    },
    [onCancel, onCommit, stopFrame]
  );

  const tweenTo = useCallback(
    (
      target: 0 | 1,
      durationMs: number,
      ease: (t: number) => number
    ) => {
      stopFrame();
      const from = progressRef.current;
      const distance = target - from;

      if (durationMs <= 0 || Math.abs(distance) < 0.001) {
        applyProgress(target);
        finish(target === 1);
        return;
      }

      const startedAt = performance.now();
      const step = (now: number) => {
        const t = clamp01((now - startedAt) / durationMs);
        applyProgress(from + distance * ease(t));
        if (t >= 1) {
          frameRef.current = null;
          finish(target === 1);
          return;
        }
        frameRef.current = requestAnimationFrame(step);
      };
      frameRef.current = requestAnimationFrame(step);
    },
    [applyProgress, finish, stopFrame]
  );

  const startTurn = useCallback(
    (spec: ViewerTurnSpec, config: TurnMotionConfig) => {
      if (activeRef.current) return;
      if (prefersReducedMotion()) {
        onCommit(spec);
        return;
      }
      const turn = { spec, config };
      activeRef.current = turn;
      setActive(turn);
      progressRef.current = 0;
      tweenTo(1, config.durationMs, easeInOutCubic);
    },
    [onCommit, tweenTo]
  );

  const startDrag = useCallback(
    (spec: ViewerTurnSpec, config: TurnMotionConfig) => {
      if (activeRef.current) return false;
      const turn = { spec, config };
      activeRef.current = turn;
      setActive(turn);
      progressRef.current = 0;
      velocityRef.current = { progress: 0, time: performance.now(), perSecond: 0 };
      return true;
    },
    []
  );

  const moveDrag = useCallback(
    (progress: number) => {
      if (!activeRef.current) return;
      const clamped = clamp01(progress);
      const now = performance.now();
      const last = velocityRef.current;
      const dt = now - last.time;
      if (dt > 0) {
        velocityRef.current = {
          progress: clamped,
          time: now,
          perSecond: ((clamped - last.progress) / dt) * 1000,
        };
      }
      applyProgress(clamped);
    },
    [applyProgress]
  );

  const endDrag = useCallback(() => {
    const turn = activeRef.current;
    if (!turn) return;
    const progress = progressRef.current;
    const velocity = velocityRef.current.perSecond;

    const commit =
      velocity > 0.9 ? true : velocity < -0.9 ? false : progress >= 0.45;
    const target: 0 | 1 = commit ? 1 : 0;
    const distance = Math.abs(target - progress);
    const durationMs = prefersReducedMotion()
      ? 0
      : 180 + 340 * distance;

    tweenTo(target, durationMs, easeOutCubic);
  }, [tweenTo]);

  const overlayRef = useCallback(
    (node: HTMLDivElement | null) => {
      nodeRef.current = node;
      if (node) applyProgress(progressRef.current);
    },
    [applyProgress]
  );

  return { active, overlayRef, startTurn, startDrag, moveDrag, endDrag };
}
