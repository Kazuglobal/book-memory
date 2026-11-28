// @vitest-environment happy-dom
// LP 3D shelf queue 2026-09-28, #4 / 9a・9b・9g: LandingShelf3D keeps the CSS
// shelf on the server and on devices without WebGL, swaps to 3D only once it is
// ready, never lets keyboard or screen-reader users reach the hidden 3D layer,
// and falls back to CSS when 3D never becomes ready or throws.
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { featuredBooks } from "@/components/lp/omoide/sampleShelf";

type StubProps = {
  demo?: boolean;
  books: { id: string }[];
  loadPages: (book: { id: string }) => Promise<unknown[]>;
  autoAdvanceMs?: number;
  stageClassName?: string;
  onReady?: () => void;
  onContextLost?: () => void;
};
const received: StubProps[] = [];
const stubBehaviour = { throwOnRender: false };

// next/dynamic would load the real three.js shelf; hand back a stub instead.
vi.mock("next/dynamic", () => ({
  default: () =>
    function Shelf3DStub(props: StubProps) {
      if (stubBehaviour.throwOnRender) throw new Error("WebGL context lost");
      received.push(props);
      return (
        <button type="button" data-testid="shelf3d-stub" onClick={() => props.onReady?.()}>
          3D
        </button>
      );
    },
}));

import { LandingShelf3D } from "@/components/lp/omoide/LandingShelf3D";

let observerCallback: IntersectionObserverCallback | null = null;
let getContextCalls = 0;

function enableWebgl(enabled: boolean) {
  const context = { getExtension: () => ({ loseContext: () => undefined }) };
  HTMLCanvasElement.prototype.getContext = vi.fn(() => {
    getContextCalls += 1;
    return enabled ? (context as unknown as RenderingContext) : null;
  }) as unknown as HTMLCanvasElement["getContext"];
}

function element() {
  return (
    <LandingShelf3D
      stageHeader={<p>クラスのタブ</p>}
      fallback={<p>CSSの本棚</p>}
      books={featuredBooks("ja")}
      locale="ja"
      shelfName="見本の本棚"
      autoAdvanceMs={3500}
      stageClassName="h-[420px]"
      reserveClassName="min-h-[420px]"
    />
  );
}

async function bringIntoViewAndIdle() {
  await act(async () => {
    observerCallback?.(
      [{ isIntersecting: true } as IntersectionObserverEntry],
      {} as IntersectionObserver
    );
    vi.advanceTimersByTime(600);
  });
}

const fallbackLayer = () => screen.getByText("CSSの本棚").closest(".lp-shelf3d__fallback") as HTMLElement;
const stageLayer = () => screen.getByTestId("shelf3d-stub").closest(".lp-shelf3d__stage") as HTMLElement;

describe("LandingShelf3D", () => {
  beforeEach(() => {
    received.length = 0;
    observerCallback = null;
    getContextCalls = 0;
    stubBehaviour.throwOnRender = false;
    vi.useFakeTimers();
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        constructor(callback: IntersectionObserverCallback) {
          observerCallback = callback;
        }
        observe() {}
        disconnect() {}
      }
    );
    vi.stubGlobal("requestIdleCallback", undefined);
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("renders only the CSS shelf on the server, in a cell that already reserves the 3D height", () => {
    const markup = renderToStaticMarkup(element());

    expect(markup).toContain("CSSの本棚");
    expect(markup).toContain('data-shelf3d-state="css"');
    expect(markup).toContain("min-h-[420px]");
    expect(markup).not.toContain("shelf3d-stub");
    // The 3D-only header (e.g. class tabs) never appears in the CSS version.
    expect(markup).not.toContain("クラスのタブ");
  });

  it("does not probe WebGL until the shelf is near the viewport and the browser is idle", async () => {
    enableWebgl(true);
    render(element());

    expect(getContextCalls).toBe(0);
    await bringIntoViewAndIdle();
    expect(getContextCalls).toBeGreaterThan(0);
  });

  it("never loads 3D without WebGL", async () => {
    enableWebgl(false);
    render(element());

    await bringIntoViewAndIdle();
    await act(async () => {
      vi.advanceTimersByTime(20_000);
    });

    expect(screen.getByText("CSSの本棚")).toBeTruthy();
    expect(screen.queryByTestId("shelf3d-stub")).toBeNull();
  });

  it("keeps the unready 3D layer out of reach, then swaps without changing the layout", async () => {
    enableWebgl(true);
    render(element());
    await bringIntoViewAndIdle();

    // Mounted but not ready: invisible, aria-hidden and inert (no Tab stop).
    expect(stageLayer().getAttribute("aria-hidden")).toBe("true");
    expect(stageLayer().hasAttribute("inert")).toBe(true);
    expect(fallbackLayer().hasAttribute("inert")).toBe(false);
    expect(screen.getByText("クラスのタブ")).toBeTruthy();

    const props = received.at(-1)!;
    expect(props.demo).toBe(true);
    expect(props.autoAdvanceMs).toBe(3500);
    expect(props.stageClassName).toBe("h-[420px]");
    expect(props.books[0].id).toBe("lp-featured-nurse-dawn");
    await expect(props.loadPages(props.books[0])).resolves.toHaveLength(4);

    await act(async () => {
      screen.getByTestId("shelf3d-stub").click();
    });

    // The CSS layer stays in the cell (keeps its height) but is hidden from everyone.
    expect(fallbackLayer().getAttribute("data-hidden")).toBe("true");
    expect(fallbackLayer().getAttribute("aria-hidden")).toBe("true");
    expect(fallbackLayer().hasAttribute("inert")).toBe(true);
    expect(stageLayer().hasAttribute("inert")).toBe(false);
    expect(stageLayer().getAttribute("aria-hidden")).toBeNull();
    expect(document.querySelector('[data-shelf3d-state="3d"]')).toBeTruthy();
  });

  it("gives up on 3D and keeps the CSS shelf when it never becomes ready", async () => {
    enableWebgl(true);
    render(element());
    await bringIntoViewAndIdle();
    expect(screen.getByTestId("shelf3d-stub")).toBeTruthy();

    await act(async () => {
      vi.advanceTimersByTime(15_000);
    });

    expect(screen.queryByTestId("shelf3d-stub")).toBeNull();
    expect(fallbackLayer().getAttribute("data-hidden")).toBe("false");
    expect(document.querySelector('[data-shelf3d-state="css"]')).toBeTruthy();
  });

  it("falls back to the CSS shelf when the 3D shelf throws", async () => {
    enableWebgl(true);
    stubBehaviour.throwOnRender = true;
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    render(element());

    await bringIntoViewAndIdle();

    expect(screen.queryByTestId("shelf3d-stub")).toBeNull();
    expect(document.querySelector(".lp-shelf3d__stage")).toBeNull();
    expect(screen.getByText("CSSの本棚")).toBeTruthy();
    errorSpy.mockRestore();
  });

  it("falls back to the CSS shelf when WebGL context is lost after becoming ready", async () => {
    enableWebgl(true);
    render(element());
    await bringIntoViewAndIdle();

    await act(async () => {
      screen.getByTestId("shelf3d-stub").click();
    });
    expect(document.querySelector('[data-shelf3d-state="3d"]')).toBeTruthy();

    await act(async () => {
      received.at(-1)?.onContextLost?.();
    });

    expect(screen.queryByTestId("shelf3d-stub")).toBeNull();
    expect(fallbackLayer().getAttribute("data-hidden")).toBe("false");
    expect(document.querySelector('[data-shelf3d-state="css"]')).toBeTruthy();
  });
});
