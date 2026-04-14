// @vitest-environment happy-dom
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { render, cleanup, fireEvent } from "@testing-library/react";
import PageTurnOverlay from "@/components/PageTurnOverlay";
import type { PageData } from "@/types";

const pages: PageData[] = [
  {
    id: "page-1",
    pageIndex: 0,
    text: "はじめてのページ",
    narration: "はじめてのページ",
    imagePath: "/cover.png",
    imageStatus: "completed",
  },
  {
    id: "page-2",
    pageIndex: 1,
    text: "つぎのページ",
    narration: "つぎのページ",
    imagePath: "/page-2.png",
    imageStatus: "completed",
  },
  {
    id: "page-3",
    pageIndex: 2,
    text: "みっつめのページ",
    narration: "みっつめのページ",
    imagePath: "/page-3.png",
    imageStatus: "completed",
  },
];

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

describe("PageTurnOverlay", () => {
  beforeEach(() => {
    mockMatchMedia(false);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("renders front and back faces for a page turn", () => {
    const markup = renderToStaticMarkup(
      React.createElement(PageTurnOverlay, {
        title: "思い出えほん",
        pages,
        isMobile: false,
        onComplete: () => undefined,
        spec: {
          kind: "forward",
          overlaySide: "right",
          commitPage: 2,
          underlayPage: 2,
          frontFace: { kind: "page", pageIndex: 1, layout: "right" },
          backFace: { kind: "page", pageIndex: 2, layout: "left" },
        },
      })
    );

    expect(markup).toContain("page-turn-overlay__front");
    expect(markup).toContain("page-turn-overlay__back");
    expect(markup).toContain('aria-hidden="true"');
    expect(markup).toContain("PAGE 2");
    expect(markup).toContain("PAGE 3");
  });

  it("renders the cover and inside cover faces for cover opening", () => {
    const markup = renderToStaticMarkup(
      React.createElement(PageTurnOverlay, {
        title: "思い出えほん",
        pages,
        isMobile: false,
        onComplete: () => undefined,
        spec: {
          kind: "cover-open",
          overlaySide: "full",
          commitPage: 0,
          underlayPage: 0,
          frontFace: { kind: "cover" },
          backFace: { kind: "inside-cover" },
        },
      })
    );

    expect(markup).toContain("OMOIDE EHON");
    expect(markup).toContain("page-turn-overlay__inside-cover");
  });

  it("sets aria-hidden on overlay root", () => {
    const { container } = render(
      React.createElement(PageTurnOverlay, {
        title: "思い出えほん",
        pages,
        isMobile: false,
        onComplete: () => undefined,
        spec: {
          kind: "forward",
          overlaySide: "right",
          commitPage: 2,
          underlayPage: 2,
          frontFace: { kind: "page", pageIndex: 1, layout: "right" },
          backFace: { kind: "page", pageIndex: 2, layout: "left" },
        },
      })
    );

    const root = container.firstElementChild as HTMLElement;
    expect(root.getAttribute("aria-hidden")).toBe("true");
  });

  it("calls onComplete immediately when prefers-reduced-motion is reduce", () => {
    mockMatchMedia(true);

    const onComplete = vi.fn();
    render(
      React.createElement(PageTurnOverlay, {
        title: "思い出えほん",
        pages,
        isMobile: true,
        onComplete,
        spec: {
          kind: "forward",
          overlaySide: "full",
          commitPage: 1,
          underlayPage: 1,
          frontFace: { kind: "page", pageIndex: 0, layout: "single" },
          backFace: { kind: "page", pageIndex: 1, layout: "single" },
        },
      })
    );

    expect(onComplete).toHaveBeenCalledTimes(1);
  });

  it("ignores animationEnd events from child elements", () => {
    const onComplete = vi.fn();
    const { container } = render(
      React.createElement(PageTurnOverlay, {
        title: "思い出えほん",
        pages,
        isMobile: false,
        onComplete,
        spec: {
          kind: "forward",
          overlaySide: "right",
          commitPage: 2,
          underlayPage: 2,
          frontFace: { kind: "page", pageIndex: 1, layout: "right" },
          backFace: { kind: "page", pageIndex: 2, layout: "left" },
        },
      })
    );

    const child = container.querySelector(".page-turn-overlay__shadow") as HTMLElement;
    fireEvent.animationEnd(child, { animationName: "viewer-page-turn-forward" });

    expect(onComplete).not.toHaveBeenCalled();
  });

  it("ignores animationEnd events with non-viewer animation names", () => {
    const onComplete = vi.fn();
    const { container } = render(
      React.createElement(PageTurnOverlay, {
        title: "思い出えほん",
        pages,
        isMobile: false,
        onComplete,
        spec: {
          kind: "forward",
          overlaySide: "right",
          commitPage: 2,
          underlayPage: 2,
          frontFace: { kind: "page", pageIndex: 1, layout: "right" },
          backFace: { kind: "page", pageIndex: 2, layout: "left" },
        },
      })
    );

    const root = container.firstElementChild as HTMLElement;
    fireEvent.animationEnd(root, { animationName: "page-turn-shimmer" });

    expect(onComplete).not.toHaveBeenCalled();
  });

  it("calls onComplete for viewer- animationEnd on root element", () => {
    const onComplete = vi.fn();
    const { container } = render(
      React.createElement(PageTurnOverlay, {
        title: "思い出えほん",
        pages,
        isMobile: false,
        onComplete,
        spec: {
          kind: "forward",
          overlaySide: "right",
          commitPage: 2,
          underlayPage: 2,
          frontFace: { kind: "page", pageIndex: 1, layout: "right" },
          backFace: { kind: "page", pageIndex: 2, layout: "left" },
        },
      })
    );

    const root = container.firstElementChild as HTMLElement;
    fireEvent.animationEnd(root, { animationName: "viewer-page-turn-forward" });

    expect(onComplete).toHaveBeenCalledTimes(1);
  });
});
