// @vitest-environment happy-dom
import { describe, expect, it, afterEach } from "vitest";
import React from "react";
import { cleanup } from "@testing-library/react";
import { renderMarkupWithIntl, renderWithIntl } from "@/test-utils/intl";
import PageTurnOverlay from "@/components/PageTurnOverlay";
import type { PageData } from "@/types";
import type { ViewerTurnSpec } from "@/lib/bookLayout";

const pages: PageData[] = [
  {
    id: "page-1",
    pageIndex: 0,
    text: "はじめてのページ",
    imagePath: "/cover.png",
    imageStatus: "completed",
  },
  {
    id: "page-2",
    pageIndex: 1,
    text: "つぎのページ",
    imagePath: "/page-2.png",
    imageStatus: "completed",
  },
  {
    id: "page-3",
    pageIndex: 2,
    text: "みっつめのページ",
    imagePath: "/page-3.png",
    imageStatus: "completed",
  },
];

const forwardSpec: ViewerTurnSpec = {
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
  underlaySheets: {
    left: { mode: "text", pageIndex: 0 },
    right: { mode: "blank" },
  },
};

describe("PageTurnOverlay", () => {
  afterEach(() => {
    cleanup();
  });

  it("renders front and back face slices for every mesh segment", () => {
    const { container } = renderWithIntl(
      React.createElement(PageTurnOverlay, {
        title: "思い出えほん",
        pages,
        segments: 6,
        isMobile: false,
        spec: forwardSpec,
      })
    );

    expect(container.querySelectorAll(".page-leaf__seg")).toHaveLength(6);
    expect(container.querySelectorAll(".page-leaf__face--front")).toHaveLength(6);
    expect(container.querySelectorAll(".page-leaf__face--back")).toHaveLength(6);
  });

  it("renders the moving sheet contents on both faces", () => {
    const markup = renderMarkupWithIntl(
      React.createElement(PageTurnOverlay, {
        title: "思い出えほん",
        pages,
        segments: 6,
        isMobile: false,
        spec: forwardSpec,
      })
    );

    expect(markup).toContain("2ページ目のイラスト");
    expect(markup).toContain("みっつめのページ");
  });

  it("sets aria-hidden and the anchor class on the overlay root", () => {
    const { container } = renderWithIntl(
      React.createElement(PageTurnOverlay, {
        title: "思い出えほん",
        pages,
        segments: 6,
        isMobile: false,
        spec: forwardSpec,
      })
    );

    const root = container.firstElementChild as HTMLElement;
    expect(root.getAttribute("aria-hidden")).toBe("true");
    expect(root.classList.contains("page-turn-overlay--anchor-left")).toBe(true);
  });

  it("anchors backward turns at the right edge (the spine side)", () => {
    const { container } = renderWithIntl(
      React.createElement(PageTurnOverlay, {
        title: "思い出えほん",
        pages,
        segments: 6,
        isMobile: false,
        spec: {
          ...forwardSpec,
          kind: "backward",
          overlaySide: "left",
        },
      })
    );

    const root = container.firstElementChild as HTMLElement;
    expect(root.classList.contains("page-turn-overlay--anchor-right")).toBe(true);
  });

  it("renders the cover as a single rigid board with the inside cover behind", () => {
    const { container } = renderWithIntl(
      React.createElement(PageTurnOverlay, {
        title: "思い出えほん",
        pages,
        segments: 1,
        isMobile: false,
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

    expect(container.querySelectorAll(".page-leaf__seg")).toHaveLength(1);
    expect(container.textContent).toContain("思い出えほん");
    expect(
      container.querySelector(".page-turn-overlay__inside-cover")
    ).not.toBeNull();
  });

  it("renders mobile single-page faces", () => {
    const markup = renderMarkupWithIntl(
      React.createElement(PageTurnOverlay, {
        title: "思い出えほん",
        pages,
        segments: 4,
        isMobile: true,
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

    expect(markup).toContain("mobile-book-page");
    expect(markup).toContain("つぎのページ");
  });
});
