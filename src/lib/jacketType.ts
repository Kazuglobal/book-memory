import type { CSSProperties } from "react";

// Leave room for Japanese punctuation and word wrapping on narrow book covers.
export function jacketType(title: string): CSSProperties {
  const ems = Array.from(title).reduce((width, c) => width + (/^[ -~]$/.test(c) ? .62 : 1), 0);
  const size = Math.max(4.1, Math.min(8, 128 / Math.max(1, ems)));
  return { "--jacket-size": size + "cqw" } as CSSProperties;
}
