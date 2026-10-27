"use client";

// Hero "storybook opens" Lottie. Plays once on mount and settles on the open
// book. Honours prefers-reduced-motion by jumping straight to the open spread.
// Uses the light lottie-web build (no expressions needed by this animation).

import { useEffect, useRef } from "react";
import type { AnimationItem } from "lottie-web";
import animationData from "./book-open.json";

export function HeroLottie({
  size = 168,
  className,
  label,
}: {
  size?: number;
  className?: string;
  /** Accessible name in the page language (UX-07). */
  label: string;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let anim: AnimationItem | undefined;
    let cancelled = false;

    const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

    // Load lottie-web only in the browser (light build — no expressions needed).
    import("lottie-web/build/player/lottie_light").then(({ default: lottie }) => {
      if (cancelled || !containerRef.current) return;
      anim = lottie.loadAnimation({
        container: containerRef.current,
        renderer: "svg",
        loop: false,
        autoplay: !reduceMotion,
        animationData: animationData as unknown as object,
      });
      if (reduceMotion) {
        // Skip the motion; show the settled open book.
        anim.goToAndStop(anim.totalFrames - 1, true);
      }
    });

    return () => {
      cancelled = true;
      anim?.destroy();
    };
  }, []);

  return (
    <div
      ref={containerRef}
      className={className}
      role="img"
      aria-label={label}
      style={{ width: size, height: size, margin: "0 auto" }}
    />
  );
}
