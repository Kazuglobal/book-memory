// @vitest-environment happy-dom
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import {
  getTurnMotionConfig,
  useTurnMotion,
  type TurnMotionConfig,
} from "@/lib/useTurnMotion";
import type { ViewerTurnSpec } from "@/lib/bookLayout";

const spec: ViewerTurnSpec = {
  kind: "forward",
  overlaySide: "right",
  commitPage: 2,
  underlayPage: 2,
  frontFace: {
    kind: "sheet",
    sheet: { mode: "image", pageIndex: 1 },
    side: "right",
  },
  backFace: {
    kind: "sheet",
    sheet: { mode: "text", pageIndex: 2 },
    side: "left",
  },
};

const config: TurnMotionConfig = {
  direction: -1,
  segments: 6,
  bendMaxDeg: 14,
  liftPx: 38,
  fade: false,
  durationMs: 950,
};

let now = 0;
let rafQueue: FrameRequestCallback[] = [];

function flushFrames(totalMs: number, stepMs = 100) {
  const steps = Math.ceil(totalMs / stepMs) + 1;
  for (let i = 0; i < steps; i++) {
    now += stepMs;
    const callbacks = rafQueue.splice(0);
    act(() => {
      callbacks.forEach((cb) => cb(now));
    });
  }
}

function mockMatchMedia(reducedMotion: boolean) {
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: reducedMotion && query === "(prefers-reduced-motion: reduce)",
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }));
}

describe("useTurnMotion", () => {
  beforeEach(() => {
    now = 0;
    rafQueue = [];
    mockMatchMedia(false);
    vi.stubGlobal(
      "requestAnimationFrame",
      (cb: FrameRequestCallback): number => {
        rafQueue.push(cb);
        return rafQueue.length;
      }
    );
    vi.stubGlobal("cancelAnimationFrame", () => undefined);
    vi.spyOn(performance, "now").mockImplementation(() => now);
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("commits immediately without mounting a turn when reduced motion is preferred", () => {
    mockMatchMedia(true);
    const onCommit = vi.fn();
    const { result } = renderHook(() => useTurnMotion({ onCommit }));

    act(() => {
      result.current.startTurn(spec, config);
    });

    expect(onCommit).toHaveBeenCalledExactlyOnceWith(spec);
    expect(result.current.active).toBeNull();
  });

  it("runs an automatic turn to completion and commits once", () => {
    const onCommit = vi.fn();
    const { result } = renderHook(() => useTurnMotion({ onCommit }));

    act(() => {
      result.current.startTurn(spec, config);
    });

    expect(result.current.active?.spec).toBe(spec);

    flushFrames(config.durationMs + 200);

    expect(onCommit).toHaveBeenCalledExactlyOnceWith(spec);
    expect(result.current.active).toBeNull();
  });

  it("commits a drag released past the threshold", () => {
    const onCommit = vi.fn();
    const onCancel = vi.fn();
    const { result } = renderHook(() => useTurnMotion({ onCommit, onCancel }));

    act(() => {
      result.current.startDrag(spec, config);
    });
    now += 1000;
    act(() => {
      result.current.moveDrag(0.6);
    });
    act(() => {
      result.current.endDrag();
    });
    flushFrames(800);

    expect(onCommit).toHaveBeenCalledExactlyOnceWith(spec);
    expect(onCancel).not.toHaveBeenCalled();
  });

  it("cancels a slow drag released before the threshold", () => {
    const onCommit = vi.fn();
    const onCancel = vi.fn();
    const { result } = renderHook(() => useTurnMotion({ onCommit, onCancel }));

    act(() => {
      result.current.startDrag(spec, config);
    });
    now += 1000;
    act(() => {
      result.current.moveDrag(0.2);
    });
    act(() => {
      result.current.endDrag();
    });
    flushFrames(800);

    expect(onCancel).toHaveBeenCalledExactlyOnceWith(spec);
    expect(onCommit).not.toHaveBeenCalled();
    expect(result.current.active).toBeNull();
  });

  it("commits a fast flick even at low progress", () => {
    const onCommit = vi.fn();
    const onCancel = vi.fn();
    const { result } = renderHook(() => useTurnMotion({ onCommit, onCancel }));

    act(() => {
      result.current.startDrag(spec, config);
    });
    now += 100;
    act(() => {
      result.current.moveDrag(0.25);
    });
    act(() => {
      result.current.endDrag();
    });
    flushFrames(800);

    expect(onCommit).toHaveBeenCalledExactlyOnceWith(spec);
    expect(onCancel).not.toHaveBeenCalled();
  });
});

describe("getTurnMotionConfig", () => {
  it("gives paper pages a segmented bending mesh", () => {
    expect(getTurnMotionConfig(spec, false)).toMatchObject({
      direction: -1,
      segments: 6,
      bendMaxDeg: 18,
      fade: false,
    });
    expect(getTurnMotionConfig(spec, true)).toMatchObject({
      segments: 4,
      bendMaxDeg: 12,
    });
  });

  it("keeps hardcovers rigid and fades them out at the end", () => {
    const coverSpec: ViewerTurnSpec = {
      kind: "cover-open",
      overlaySide: "full",
      commitPage: 0,
      underlayPage: 0,
      frontFace: { kind: "cover" },
      backFace: { kind: "inside-cover" },
    };

    expect(getTurnMotionConfig(coverSpec, false)).toMatchObject({
      direction: -1,
      segments: 1,
      bendMaxDeg: 0,
      fade: true,
    });
  });
});
