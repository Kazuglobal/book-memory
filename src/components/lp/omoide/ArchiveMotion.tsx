"use client";

// Editorial motion primitives matching ShelfArchive / BookDetailSheet:
// - cubic-bezier(0.2, 0.8, 0.2, 1) ease-out curves
// - Mask-rise typography & gentle vertical settle
// - SSR-safe (content is visible without JS and never flickers above the fold)
// - Honours prefers-reduced-motion

import { type CSSProperties, type ReactNode, useEffect, useRef, useState } from "react";
import { useReducedMotion } from "./useReducedMotion";

export function ArchiveReveal({
  children,
  delayMs = 0,
  className,
  style,
}: {
  children: ReactNode;
  delayMs?: number;
  className?: string;
  style?: CSSProperties;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const reducedMotion = useReducedMotion();
  const [state, setState] = useState<"idle" | "hidden" | "visible">("idle");

  useEffect(() => {
    const node = ref.current;
    if (!node || reducedMotion || typeof IntersectionObserver === "undefined") {
      setState("visible");
      return;
    }
    const rect = node.getBoundingClientRect();
    // Elements already inside (or above) the initial viewport stay visible immediately.
    if (rect.top <= window.innerHeight * 0.96) {
      setState("visible");
      return;
    }
    setState("hidden");
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setState("visible");
          observer.disconnect();
        }
      },
      { threshold: 0.06, rootMargin: "0px 0px -32px 0px" }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [reducedMotion]);

  return (
    <div
      ref={ref}
      className={["lp-reveal", className].filter(Boolean).join(" ")}
      data-reveal={state}
      style={{
        ...(delayMs > 0 ? ({ "--reveal-delay": `${delayMs}ms` } as CSSProperties) : {}),
        ...style,
      }}
    >
      {children}
    </div>
  );
}

/**
 * Editorial section eyebrow echoing ShelfArchive's `.brand` header:
 * cobalt index number + thin 28px cobalt rule + wide-tracked eyebrow label.
 */
export function ArchiveEyebrow({
  index,
  label,
  style,
}: {
  index: string;
  label: string;
  style?: CSSProperties;
}) {
  return (
    <div className="lp-eyebrow-row" style={style}>
      <span className="lp-eyebrow-index" aria-hidden="true">
        {index}
      </span>
      <span className="lp-eyebrow-rule" aria-hidden="true" />
      <span className="eyebrow">{label}</span>
    </div>
  );
}
