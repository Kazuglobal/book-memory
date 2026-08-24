import { describe, expect, it } from "vitest";
import {
  BOOK_GAP,
  PRESENTED_Z,
  bookDimensions,
  computeShelfLayout,
  xAtIndex,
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
  focusedPose,
  smoothstep,
} from "@/lib/shelf3d/motion";
import { bookFootprint, findOverlappingPair } from "@/lib/shelf3d/collision";

const BOOKS = Array.from({ length: 24 }, (_, index) => ({
  id: `clbook${index.toString().padStart(4, "0")}xyz`,
}));

const LAYOUT = computeShelfLayout(BOOKS);

function poseFor(slotIndex: number, outgoing: number, incoming: number, phase: (typeof BROWSE_PHASE_ORDER)[number], progress: number) {
  if (slotIndex === outgoing) {
    return browseMotionPose("outgoing", phase, progress, LAYOUT.rotationLaneZ);
  }
  if (slotIndex === incoming) {
    return browseMotionPose("incoming", phase, progress, LAYOUT.rotationLaneZ);
  }
  return SHELVED_POSE;
}

describe("shelf3d layout", () => {
  it("gives every book a deterministic size derived from its id", () => {
    const first = bookDimensions("clbookaaaa", 0);
    const again = bookDimensions("clbookaaaa", 0);
    const other = bookDimensions("clbookbbbb", 0);

    expect(again).toEqual(first);
    expect(other.height).not.toBe(first.height);
    expect(first.height).toBeGreaterThanOrEqual(1.9);
    expect(first.height).toBeLessThanOrEqual(2.16);
    expect(first.thickness).toBeGreaterThanOrEqual(0.17);
    expect(first.thickness).toBeLessThanOrEqual(0.29);
  });

  it("packs books left to right leaving the configured air gap", () => {
    for (let i = 1; i < LAYOUT.slots.length; i += 1) {
      const previous = LAYOUT.slots[i - 1];
      const current = LAYOUT.slots[i];
      const edgeDistance =
        current.x - current.thickness / 2 - (previous.x + previous.thickness / 2);
      expect(edgeDistance).toBeCloseTo(BOOK_GAP, 10);
    }
  });

  it("extends the shelf board well past both ends so it reads as continuous", () => {
    const run = LAYOUT.slots[LAYOUT.slots.length - 1].x + LAYOUT.slots[LAYOUT.slots.length - 1].thickness / 2;
    expect(LAYOUT.boardWidth).toBeGreaterThan(run + 4);
  });

  it("derives a rotation lane that sits in front of the presented position", () => {
    expect(LAYOUT.rotationLaneZ).toBeGreaterThan(PRESENTED_Z);
    expect(LAYOUT.rotationLaneZ).toBeLessThan(1.4);
  });

  it("interpolates x between neighbouring slots for fractional scroll positions", () => {
    expect(xAtIndex(LAYOUT.slots, 0)).toBeCloseTo(LAYOUT.slots[0].x, 10);
    expect(xAtIndex(LAYOUT.slots, 3)).toBeCloseTo(LAYOUT.slots[3].x, 10);
    const midpoint = xAtIndex(LAYOUT.slots, 3.5);
    expect(midpoint).toBeGreaterThan(LAYOUT.slots[3].x);
    expect(midpoint).toBeLessThan(LAYOUT.slots[4].x);
  });

  it("clamps out-of-range scroll positions to the ends", () => {
    expect(xAtIndex(LAYOUT.slots, -5)).toBeCloseTo(LAYOUT.slots[0].x, 10);
    expect(xAtIndex(LAYOUT.slots, 999)).toBeCloseTo(
      LAYOUT.slots[LAYOUT.slots.length - 1].x,
      10
    );
    expect(xAtIndex([], 3)).toBe(0);
  });
});

describe("shelf3d motion", () => {
  it("starts and ends the browse choreography on the canonical poses", () => {
    const first = browseMotionPose("outgoing", "retire", 0, LAYOUT.rotationLaneZ);
    expect(first).toEqual(PRESENTED_POSE);

    const last = browseMotionPose("incoming", "present", 1, LAYOUT.rotationLaneZ);
    expect(last.z).toBeCloseTo(PRESENTED_POSE.z, 10);
    expect(last.yaw).toBeCloseTo(PRESENTED_POSE.yaw, 10);
    expect(last.scale).toBeCloseTo(PRESENTED_POSE.scale, 10);
  });

  it("hands off between phases without a jump", () => {
    for (const role of ["outgoing", "incoming"] as const) {
      for (let i = 0; i < BROWSE_PHASE_ORDER.length - 1; i += 1) {
        const end = browseMotionPose(role, BROWSE_PHASE_ORDER[i], 1, LAYOUT.rotationLaneZ);
        const start = browseMotionPose(role, BROWSE_PHASE_ORDER[i + 1], 0, LAYOUT.rotationLaneZ);
        expect(start.x).toBeCloseTo(end.x, 10);
        expect(start.z).toBeCloseTo(end.z, 10);
        expect(start.yaw).toBeCloseTo(end.yaw, 10);
        expect(start.scale).toBeCloseTo(end.scale, 10);
      }
    }
  });

  it("never translates and rotates in the same phase", () => {
    for (const role of ["outgoing", "incoming"] as const) {
      for (const phase of BROWSE_PHASE_ORDER) {
        const start = browseMotionPose(role, phase, 0, LAYOUT.rotationLaneZ);
        const end = browseMotionPose(role, phase, 1, LAYOUT.rotationLaneZ);
        const rotated = Math.abs(end.yaw - start.yaw) > 1e-9;
        const translated = Math.abs(end.z - start.z) > 1e-9;
        expect(rotated && translated).toBe(false);
      }
    }
  });

  it("shortens every phase for reduced-motion users but keeps a visible floor", () => {
    for (const phase of BROWSE_PHASE_ORDER) {
      const normal = browsePhaseDuration(phase, false);
      const reduced = browsePhaseDuration(phase, true);
      expect(reduced).toBeLessThan(normal);
      expect(reduced).toBeGreaterThanOrEqual(0.05);
    }
  });

  it("clears the shelf in z before shifting the focused book sideways", () => {
    const early = focusedPose(0.3, DESKTOP_FOCUS);
    expect(early.z).toBeGreaterThan(PRESENTED_Z);
    expect(early.x).toBeCloseTo(0, 10);

    const done = focusedPose(1, DESKTOP_FOCUS);
    expect(done.z).toBeCloseTo(DESKTOP_FOCUS.z, 10);
    expect(done.x).toBeCloseTo(DESKTOP_FOCUS.x, 10);
    expect(done.scale).toBeCloseTo(DESKTOP_FOCUS.scale, 10);
  });

  it("keeps the focused book centred on narrow screens", () => {
    expect(focusedPose(1, COMPACT_FOCUS).x).toBeCloseTo(0, 10);
  });

  it("smoothstep is clamped and monotonic", () => {
    expect(smoothstep(-1)).toBe(0);
    expect(smoothstep(2)).toBe(1);
    expect(smoothstep(0.5)).toBeCloseTo(0.5, 10);
    expect(smoothstep(0.25)).toBeLessThan(smoothstep(0.75));
  });

  it("damps toward the target independently of frame rate", () => {
    const lambda = 10;
    const total = 0.5;

    let coarse = 0;
    coarse = damp(coarse, 1, lambda, total);

    let fine = 0;
    for (let i = 0; i < 50; i += 1) {
      fine = damp(fine, 1, lambda, total / 50);
    }

    expect(fine).toBeCloseTo(coarse, 6);
  });
});

describe("shelf3d collision safety", () => {
  const SAMPLES = 21;

  function assertNoOverlapDuringTransition(outgoing: number, incoming: number) {
    for (const phase of BROWSE_PHASE_ORDER) {
      for (let step = 0; step < SAMPLES; step += 1) {
        const progress = step / (SAMPLES - 1);
        const footprints = LAYOUT.slots.map((slot) => ({
          id: `${slot.id}@${phase}:${progress.toFixed(2)}`,
          footprint: bookFootprint(
            slot,
            poseFor(slot.index, outgoing, incoming, phase, progress)
          ),
        }));

        const pair = findOverlappingPair(footprints);
        expect(
          pair,
          `overlap during ${phase} at ${progress.toFixed(2)} moving ${outgoing}->${incoming}: ${pair?.join(" / ")}`
        ).toBeNull();
      }
    }
  }

  it("keeps every book separated across neighbouring browse transitions", () => {
    for (let index = 0; index < LAYOUT.slots.length - 1; index += 1) {
      assertNoOverlapDuringTransition(index, index + 1);
      assertNoOverlapDuringTransition(index + 1, index);
    }
  });

  it("keeps every book separated when jumping across the shelf", () => {
    assertNoOverlapDuringTransition(0, LAYOUT.slots.length - 1);
    assertNoOverlapDuringTransition(LAYOUT.slots.length - 1, 0);
    assertNoOverlapDuringTransition(5, 17);
  });

  it("keeps the focused book clear of the shelf on both layouts", () => {
    for (const geometry of [DESKTOP_FOCUS, COMPACT_FOCUS]) {
      for (const focusIndex of [0, 7, LAYOUT.slots.length - 1]) {
        for (let step = 0; step < SAMPLES; step += 1) {
          const progress = step / (SAMPLES - 1);
          const footprints = LAYOUT.slots.map((slot) => ({
            id: slot.id,
            footprint: bookFootprint(
              slot,
              slot.index === focusIndex
                ? focusedPose(progress, geometry)
                : SHELVED_POSE
            ),
          }));
          expect(findOverlappingPair(footprints)).toBeNull();
        }
      }
    }
  });

  it("detects a real overlap so the guard above is not vacuous", () => {
    const slot = LAYOUT.slots[0];
    const a = bookFootprint(slot, SHELVED_POSE);
    const b = bookFootprint({ ...slot, x: slot.x + 0.01 }, SHELVED_POSE);
    expect(findOverlappingPair([
      { id: "a", footprint: a },
      { id: "b", footprint: b },
    ])).toEqual(["a", "b"]);
  });
});
