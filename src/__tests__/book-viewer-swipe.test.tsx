// @vitest-environment happy-dom
// スマホのリーダーは、横のスワイプでページがめくれる（めくりが指に付いてくる）。
// 縦の動きは本文のスクロールに任せて、めくらない（2026-11-19）。
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, screen } from "@testing-library/react";
import { renderWithIntl } from "@/test-utils/intl";
import BookViewer from "@/components/BookViewer";
import type { PageData } from "@/types";

const PAGES: PageData[] = [0, 1, 2].map((pageIndex) => ({
  id: `page-${pageIndex}`,
  pageIndex,
  text: `${pageIndex + 1}ページ目の本文です。`,
  imagePath: null,
  imageStatus: "completed",
}));

let clock = 0;

/** 電話の幅で、動きを減らす設定（めくりは指を離した瞬間に着く）。 */
function mockPhone() {
  window.matchMedia = vi.fn((query: string) => ({
    matches: query.includes("max-width: 639px") || query.includes("prefers-reduced-motion"),
    media: query,
    onchange: null,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
}

function pointer(type: string, x: number, y: number) {
  const event = new PointerEvent(type, { pointerId: 7, clientX: x, clientY: y, bubbles: true });
  window.dispatchEvent(event);
}

/** 指を置いて、steps 回に分けて動かし、離す。1 回ごとに時計を 40ms 進める。 */
function swipe(target: Element, from: [number, number], to: [number, number], steps = 6) {
  fireEvent.pointerDown(target, {
    pointerId: 7,
    pointerType: "touch",
    clientX: from[0],
    clientY: from[1],
    button: 0,
  });
  for (let i = 1; i <= steps; i += 1) {
    clock += 40;
    pointer(
      "pointermove",
      from[0] + ((to[0] - from[0]) * i) / steps,
      from[1] + ((to[1] - from[1]) * i) / steps
    );
  }
  clock += 40;
  pointer("pointerup", to[0], to[1]);
}

function pageLabel(): string {
  return document.querySelector(".book-viewer__page")?.textContent ?? "";
}

function shell(): Element {
  const node = document.querySelector(".picture-book-shell");
  if (!node) throw new Error("reader shell not rendered");
  return node;
}

describe("BookViewer swipe on a phone", () => {
  beforeEach(() => {
    mockPhone();
    clock = 0;
    vi.spyOn(performance, "now").mockImplementation(() => clock);
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(360);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("turns to the next page when the finger moves left, and back when it moves right", () => {
    renderWithIntl(<BookViewer title="北へ" pages={PAGES} showShareButton={false} />);
    expect(pageLabel()).toBe("表紙");
    expect(screen.getByText("← スワイプでめくれます →")).toBeTruthy();

    act(() => swipe(shell(), [320, 300], [60, 304]));
    expect(pageLabel()).toBe("1 / 3");
    expect(screen.queryByText("← スワイプでめくれます →")).toBeNull();

    act(() => swipe(shell(), [320, 300], [40, 300]));
    expect(pageLabel()).toBe("2 / 3");

    act(() => swipe(shell(), [40, 300], [320, 300]));
    expect(pageLabel()).toBe("1 / 3");
  });

  it("leaves a vertical move to scrolling the text", () => {
    renderWithIntl(<BookViewer title="北へ" pages={PAGES} showShareButton={false} />);
    act(() => swipe(shell(), [320, 300], [60, 300]));
    expect(pageLabel()).toBe("1 / 3");

    act(() => swipe(shell(), [180, 500], [190, 260]));
    expect(pageLabel()).toBe("1 / 3");
    expect(document.querySelector(".page-turn-overlay")).toBeNull();
  });

  it("opens a front profile by swiping and keeps story page numbers", () => {
    renderWithIntl(<BookViewer title="北へ" pages={PAGES} showShareButton={false}
      profile={{ bio: "卒業後は仙台へ。", position: "start", links: { x: "https://x.com/taro" } }} />);

    act(() => swipe(shell(), [320, 300], [60, 300]));
    expect(pageLabel()).toBe("プロフィール");
    expect(screen.getByText("卒業後は仙台へ。")).toBeTruthy();
    expect(screen.getByRole("link", { name: "X" }).getAttribute("href")).toBe("https://x.com/taro");
    expect(screen.queryByRole("link", { name: "Instagram" })).toBeNull();

    act(() => swipe(shell(), [320, 300], [60, 300]));
    expect(pageLabel()).toBe("1 / 3");
    act(() => swipe(shell(), [60, 300], [320, 300]));
    expect(pageLabel()).toBe("プロフィール");
  });

  it("lets a short, slow nudge fall back instead of turning", () => {
    renderWithIntl(<BookViewer title="北へ" pages={PAGES} showShareButton={false} />);
    act(() => swipe(shell(), [320, 300], [60, 300]));
    expect(pageLabel()).toBe("1 / 3");

    // 40px は 1 ページの 15% ほど。ゆっくり動かして離すと、めくらずに戻る。
    act(() => swipe(shell(), [200, 300], [160, 300], 8));
    expect(pageLabel()).toBe("1 / 3");
  });

  it("does nothing at either end of the book", () => {
    renderWithIntl(<BookViewer title="北へ" pages={PAGES} showShareButton={false} />);
    // 表紙から右へ（まえへ）は、前のページが無い。
    act(() => swipe(shell(), [40, 300], [320, 300]));
    expect(pageLabel()).toBe("表紙");
    expect(document.querySelector(".page-turn-overlay")).toBeNull();
  });

  it("does not start a turn from a button inside the page", () => {
    renderWithIntl(<BookViewer title="北へ" pages={PAGES} showShareButton={false} bookId="b1" editable />);
    const edit = screen.getByRole("button", { name: "タイトルを編集できます" });
    act(() => swipe(edit, [300, 300], [40, 300]));
    expect(pageLabel()).toBe("表紙");
  });
});

describe("BookViewer title saving", () => {
  beforeEach(() => {
    mockPhone();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("tells the page around it when the owner saves a new title", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(JSON.stringify({ success: true, data: { title: "あたらしい題" } }), {
          status: 200,
          headers: { "content-type": "application/json" },
        })
      )
    );
    const onTitleSaved = vi.fn();
    renderWithIntl(
      <BookViewer
        title="北へ"
        pages={PAGES}
        showShareButton={false}
        bookId="b1"
        editable
        onTitleSaved={onTitleSaved}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "タイトルを編集できます" }));
    fireEvent.change(screen.getByRole("textbox", { name: "絵本のタイトル" }), {
      target: { value: "あたらしい題" },
    });
    fireEvent.click(screen.getByRole("button", { name: "保存" }));

    await vi.waitFor(() => expect(onTitleSaved).toHaveBeenCalledWith("あたらしい題"));
    expect(screen.getByRole("heading", { level: 2, name: "あたらしい題" })).toBeTruthy();
  });
});
