// @vitest-environment happy-dom
// LP 3D shelf queue 2026-09-28, #4: LandingShelf3D keeps the CSS shelf on the
// server and on devices without WebGL, and swaps to 3D only once it is ready.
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
};
const received: StubProps[] = [];

// next/dynamic would load the real three.js shelf; hand back a stub instead.
vi.mock("next/dynamic", () => ({
  default: () =>
    function Shelf3DStub(props: StubProps) {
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

function enableWebgl(enabled: boolean) {
  const context = { getExtension: () => ({ loseContext: () => undefined }) };
  HTMLCanvasElement.prototype.getContext = vi.fn(() =>
    enabled ? (context as unknown as RenderingContext) : null
  ) as unknown as HTMLCanvasElement["getContext"];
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
    />
  );
}

describe("LandingShelf3D", () => {
  beforeEach(() => {
    received.length = 0;
    observerCallback = null;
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

  it("renders only the CSS shelf on the server", () => {
    const markup = renderToStaticMarkup(element());

    expect(markup).toContain("CSSの本棚");
    expect(markup).toContain('data-shelf3d-state="css"');
    expect(markup).not.toContain("shelf3d-stub");
    // The 3D-only header (e.g. class tabs) never appears in the CSS version.
    expect(markup).not.toContain("クラスのタブ");
  });

  it("never loads 3D without WebGL", async () => {
    enableWebgl(false);
    render(element());

    await act(async () => {
      vi.advanceTimersByTime(5000);
    });

    expect(screen.getByText("CSSの本棚")).toBeTruthy();
    expect(screen.queryByTestId("shelf3d-stub")).toBeNull();
    expect(observerCallback).toBeNull();
  });

  it("loads 3D near the viewport when idle, and swaps once the renderer is ready", async () => {
    enableWebgl(true);
    render(element());

    // Not yet near the viewport → nothing loaded.
    expect(screen.queryByTestId("shelf3d-stub")).toBeNull();

    await act(async () => {
      observerCallback?.(
        [{ isIntersecting: true } as IntersectionObserverEntry],
        {} as IntersectionObserver
      );
      vi.advanceTimersByTime(600);
    });

    // Mounted but not ready: the CSS shelf is still what people see.
    const stub = screen.getByTestId("shelf3d-stub");
    expect(screen.getByText("CSSの本棚")).toBeTruthy();
    expect(stub.closest("[aria-hidden]")).toBeTruthy();

    expect(screen.getByText("クラスのタブ")).toBeTruthy();
    const props = received.at(-1)!;
    expect(props.demo).toBe(true);
    expect(props.autoAdvanceMs).toBe(3500);
    expect(props.stageClassName).toBe("h-[420px]");
    expect(props.books[0].id).toBe("lp-featured-nurse-dawn");
    await expect(props.loadPages(props.books[0])).resolves.toHaveLength(4);

    await act(async () => {
      stub.click();
    });

    expect(screen.queryByText("CSSの本棚")).toBeNull();
    expect(screen.getByTestId("shelf3d-stub").closest("[aria-hidden]")).toBeNull();
    expect(document.querySelector('[data-shelf3d-state="3d"]')).toBeTruthy();
  });
});
