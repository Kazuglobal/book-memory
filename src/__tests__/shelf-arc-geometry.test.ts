import { describe, expect, it } from "vitest";
import {
  ARC_FILLER_SLOTS,
  arcLength,
  arcMetrics,
  blend,
  buildScreenTable,
  clampTarget,
  isOnCover,
  nearestIndexOnRuler,
  rulerFraction,
  screenScale,
  screenX,
  smoothstep,
  springStep,
  tapePose,
} from "@/lib/shelfArc/geometry";

const H = 420;
const desktop = arcMetrics(H, false);
const table = buildScreenTable(desktop.falloff);

describe("shelf arc geometry", () => {
  it("derives book dimensions from the shelf height", () => {
    expect(desktop.cover / desktop.height).toBeCloseTo(3 / 4.2, 5);
    expect(desktop.spine).toBeLessThan(desktop.cover);
    // スマホは奥行きの落ち方を急にして、狭い画面でも両端まで本が見えるようにする。
    expect(arcMetrics(H, true).falloff).toBeLessThan(desktop.falloff);
  });

  it("eases openness with a smoothstep that is flat at both ends", () => {
    expect(smoothstep(0)).toBe(0);
    expect(smoothstep(1)).toBe(1);
    expect(smoothstep(0.5)).toBeCloseTo(0.5, 10);
    expect(smoothstep(-2)).toBe(0);
    expect(smoothstep(3)).toBe(1);
  });

  it("blends the cover push smoothly and saturates past one slot", () => {
    expect(blend(0)).toBe(0);
    expect(blend(1)).toBeCloseTo(0.5, 10);
    expect(blend(4)).toBe(0.5);
    expect(blend(-4)).toBe(-0.5);
    expect(blend(-0.3)).toBeCloseTo(-blend(0.3), 10);
  });

  it("measures arc length as an odd, strictly increasing function", () => {
    expect(arcLength(0, desktop)).toBe(0);
    let previous = -Infinity;
    for (let r = -20; r <= 20; r += 0.05) {
      const u = arcLength(r, desktop);
      expect(u).toBeGreaterThan(previous);
      expect(arcLength(-r, desktop)).toBeCloseTo(-u, 6);
      previous = u;
    }
  });

  it("keeps the neighbour spine clear of the open cover", () => {
    const neighbour = arcLength(1, desktop);
    expect(neighbour - desktop.cover / 2 - desktop.spine / 2).toBeGreaterThan(desktop.gap);
  });

  it("shrinks books with distance and packs them tighter on screen", () => {
    expect(screenScale(0, desktop.falloff)).toBe(1);
    expect(screenScale(desktop.falloff, desktop.falloff)).toBeCloseTo(0.5, 10);
    expect(screenScale(-desktop.falloff, desktop.falloff)).toBeCloseTo(0.5, 10);

    const near = screenX(200, table) - screenX(100, table);
    const far = screenX(1100, table) - screenX(1000, table);
    expect(near).toBeGreaterThan(far);
    expect(screenX(-300, table)).toBeCloseTo(-screenX(300, table), 6);
    // 表の外側も伸ばして使える（極端に広い画面）。
    expect(screenX(desktop.falloff * 6, table)).toBeGreaterThan(screenX(desktop.falloff * 3, table));
  });

  it("turns the centre book to face forward and leaves spines angled towards it", () => {
    const open = tapePose(0, desktop, table);
    expect(open.visible).toBe(true);
    expect(open.openness).toBe(1);
    expect(open.rotateY).toBeCloseTo(-90, 6);
    expect(open.coverShade).toBe(0);
    expect(open.x).toBeCloseTo(0, 6);

    const right = tapePose(3, desktop, table);
    const left = tapePose(-3, desktop, table);
    expect(right.openness).toBe(0);
    expect(right.rotateY).toBeGreaterThan(0);
    expect(left.rotateY).toBeCloseTo(-right.rotateY, 6);
    expect(right.x).toBeGreaterThan(0);
    expect(left.x).toBeCloseTo(-right.x, 6);
    // 遠い本ほど奥（z が負）へ下がり、少し沈み、暗くなる。
    expect(right.z).toBeLessThan(0);
    expect(right.y).toBeGreaterThan(open.y);
    expect(tapePose(6, desktop, table).spineShade).toBeGreaterThan(right.spineShade);
  });

  it("hides books past the end of the arc", () => {
    expect(tapePose(4, desktop, table).visible).toBe(true);
    expect(tapePose(40, desktop, table).visible).toBe(false);
    expect(tapePose(-40, desktop, table).visible).toBe(false);
  });

  it("pads the shelf with enough blank books to fill the arc on both sides", () => {
    const lastVisible = tapePose(ARC_FILLER_SLOTS, desktop, table);
    expect(lastVisible.visible).toBe(false);
    expect(tapePose(ARC_FILLER_SLOTS, arcMetrics(H, true), buildScreenTable(arcMetrics(H, true).falloff)).visible).toBe(false);
  });

  it("lifts a hovered spine and tilts only the open cover", () => {
    const resting = tapePose(2, desktop, table);
    const lifted = tapePose(2, desktop, table, { lift: 1 });
    expect(lifted.y).toBeLessThan(resting.y);

    const tilted = tapePose(0, desktop, table, { tiltX: 4, tiltY: 6 });
    expect(tilted.rotateY).toBeCloseTo(-84, 6);
    expect(tilted.rotateX).toBeCloseTo(4, 6);
    expect(tapePose(3, desktop, table, { tiltX: 4, tiltY: 6 }).rotateX).toBe(0);
  });

  it("springs towards the target without overshooting and caps long frames", () => {
    const next = springStep(0, 10, 1 / 60, false);
    expect(next).toBeGreaterThan(0);
    expect(next).toBeLessThan(10);
    expect(springStep(0, 10, 1 / 60, true)).toBeGreaterThan(next);
    // 背景タブから戻った直後の巨大な dt でも一気に飛ばない。
    expect(springStep(0, 10, 5, false)).toBeCloseTo(springStep(0, 10, 0.05, false), 10);
  });

  it("clamps the target to the books, with a little give while dragging", () => {
    expect(clampTarget(-3, 5)).toBe(0);
    expect(clampTarget(9, 5)).toBe(4);
    expect(clampTarget(2.4, 5)).toBe(2.4);
    expect(clampTarget(-3, 5, 0.4)).toBe(-0.4);
    expect(clampTarget(9, 5, 0.4)).toBe(4.4);
    expect(clampTarget(3, 1)).toBe(0);
  });

  it("maps the ruler to volumes and back", () => {
    expect(rulerFraction(0, 5)).toBe(0);
    expect(rulerFraction(4, 5)).toBe(1);
    expect(rulerFraction(2, 5)).toBe(0.5);
    expect(rulerFraction(-1, 5)).toBe(0);
    expect(rulerFraction(0, 1)).toBe(0);
    expect(nearestIndexOnRuler(0.49, 5)).toBe(2);
    expect(nearestIndexOnRuler(-0.2, 5)).toBe(0);
    expect(nearestIndexOnRuler(1.4, 5)).toBe(4);
    expect(nearestIndexOnRuler(0.7, 1)).toBe(0);
  });

  it("detects the pointer over the forward-facing cover", () => {
    const centre = { x: 600, y: 300 };
    expect(isOnCover({ x: 600, y: 300 }, centre, desktop)).toBe(true);
    expect(isOnCover({ x: 600 + desktop.cover * 0.5, y: 300 }, centre, desktop)).toBe(true);
    expect(isOnCover({ x: 600 + desktop.cover, y: 300 }, centre, desktop)).toBe(false);
    expect(isOnCover({ x: 600, y: 300 + desktop.height }, centre, desktop)).toBe(false);
  });
});
