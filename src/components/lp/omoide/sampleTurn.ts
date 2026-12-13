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

// Keep the leaf legible as it crosses the centre of the spread.
export function easePageTurn(t: number) {
  return t * t * (3 - 2 * t);
}

export function paintLeaf(node: HTMLElement, progress: number, config: TurnMotionConfig) {
  const { direction, segments, bendMaxDeg, liftPx, fade } = config;
  const arc = Math.sin(Math.PI * progress);
  // The leading edge trails the hinge, then catches up as the page settles.
  // Centre the bend around the nominal angle, keeping both ends in [0, 180].
  const bend = bendMaxDeg * arc;
  const root = 180 * progress + bend / 2;
  const joint = -bend / Math.max(1, segments - 1);
  const style = node.style;
  style.setProperty("--turn-angle", direction * root + "deg");
  style.setProperty("--turn-joint", direction * joint + "deg");
  style.setProperty("--turn-lift", liftPx * arc + "px");
  style.setProperty("--turn-glow", String(arc));
  style.setProperty("--turn-shade", String(arc));
  style.setProperty("--turn-shadow-x", direction * 100 * progress + "%");
  style.setProperty("--turn-fade", String(fade ? 1 - easePageTurn(clamp01((progress - .76) / .24)) : 1));

  // Only the strip whose surface has passed vertical reveals its reverse.
  node.querySelectorAll<HTMLElement>(".sample-leaf__clip").forEach((clip, i) => {
    const angle = root + joint * i;
    clip.classList.toggle("sample-leaf__clip--reverse", angle >= 90);
    const shadow = (degrees: number) =>
      (arc * (.065 + .31 * Math.pow(Math.sin(degrees * Math.PI / 180), 6))).toFixed(3);
    clip.style.setProperty("--shade-start", shadow(angle - joint / 2));
    clip.style.setProperty("--shade-end", shadow(angle + joint / 2));
  });
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}
