// @vitest-environment happy-dom
import React, { useEffect } from "react";
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import ShelfCanvas from "@/components/shelf3d/ShelfCanvas";

let mockCanvasEl: HTMLCanvasElement;

vi.mock("@react-three/fiber", () => ({
  Canvas: ({
    onCreated,
    children,
  }: {
    onCreated?: (state: {
      gl: { domElement: HTMLCanvasElement; toneMapping: number; toneMappingExposure: number };
      scene: { background: unknown };
    }) => void;
    children?: React.ReactNode;
  }) => {
    useEffect(() => {
      onCreated?.({
        gl: { domElement: mockCanvasEl, toneMapping: 0, toneMappingExposure: 1 },
        scene: { background: null },
      });
    }, [onCreated]);
    return <div data-testid="r3f-canvas">{children}</div>;
  },
}));

vi.mock("@/components/shelf3d/ShelfScene", () => ({ default: () => null }));
vi.mock("@/components/shelf3d/OpenBook", () => ({
  default: () => null,
  SPREAD_HALF_EXTENT: 1,
}));
vi.mock("@/components/shelf3d/CameraRig", () => ({ default: () => null }));

describe("ShelfCanvas webglcontextlost handling (UX-15)", () => {
  afterEach(() => {
    cleanup();
  });

  it("notifies onContextLost when the canvas loses WebGL context and removes the listener on unmount", () => {
    mockCanvasEl = document.createElement("canvas");
    const onReady = vi.fn();
    const onContextLost = vi.fn();

    const { unmount } = render(
      <ShelfCanvas
        books={[]}
        brandLabel="omoidana"
        reducedMotion={false}
        compact={false}
        focused={false}
        reading={false}
        readingBookId={null}
        readingPages={[]}
        spread={0}
        bodyFont="sans-serif"
        active={true}
        activeIndex={0}
        onActiveIndexChange={() => undefined}
        onOpen={() => undefined}
        onSpreadChange={() => undefined}
        shelfControlsRef={{ current: null }}
        readerControlsRef={{ current: null }}
        onReady={onReady}
        onContextLost={onContextLost}
      />
    );

    expect(onReady).toHaveBeenCalledTimes(1);

    act(() => {
      mockCanvasEl.dispatchEvent(new Event("webglcontextlost"));
    });
    expect(onContextLost).toHaveBeenCalledTimes(1);

    // Unmounting must remove the listener so no late callback fires.
    unmount();
    act(() => {
      mockCanvasEl.dispatchEvent(new Event("webglcontextlost"));
    });
    expect(onContextLost).toHaveBeenCalledTimes(1);
  });
});
