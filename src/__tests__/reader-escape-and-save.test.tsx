// @vitest-environment happy-dom
// 持ち主が本棚と同じシートの上で読むとき（/book）:
//  - 題名・本文を編集中の Esc は、その編集だけを取り消す（シートは閉じない）。
//  - 本文を保存したら外へ知らせる（シートを開き直したときに古い本文へ戻らない）。
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, screen } from "@testing-library/react";
import { renderWithIntl } from "@/test-utils/intl";
import BookViewer from "@/components/BookViewer";
import ShelfInlineReader from "@/components/shelf3d/ShelfInlineReader";
import type { PageData } from "@/types";

const PAGES: PageData[] = [0, 1, 2].map((pageIndex) => ({
  id: `page-${pageIndex}`,
  pageIndex,
  text: `${pageIndex + 1}ページ目の本文です。`,
  imagePath: null,
  imageStatus: "completed",
}));

/** 動きを減らす設定（めくりは 1 フレームも待たずに着く）。phone で電話の幅。 */
function mockMatchMedia(phone: boolean) {
  window.matchMedia = vi.fn((query: string) => ({
    matches:
      query.includes("prefers-reduced-motion") || (phone && query.includes("max-width: 639px")),
    media: query,
    onchange: null,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
}

function jsonResponse(body: unknown) {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
}

describe("Esc while the owner is editing on the shelf's sheet", () => {
  beforeEach(() => mockMatchMedia(true));
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("cancels the title edit and does not close the reader", () => {
    const onClose = vi.fn();
    renderWithIntl(
      <ShelfInlineReader
        variant="sheet"
        title="北へ"
        pages={PAGES}
        shareHref={null}
        onClose={onClose}
        bookId="b1"
        editable
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "タイトルを編集できます" }));
    const input = screen.getByRole("textbox", { name: "絵本のタイトル" });
    fireEvent.change(input, { target: { value: "途中まで" } });
    const escape = fireEvent.keyDown(input, { key: "Escape" });

    // preventDefault も効いている（ブラウザの dialog も Esc で閉じない）。
    expect(escape).toBe(false);
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.queryByRole("textbox", { name: "絵本のタイトル" })).toBeNull();
    // 打ちかけの題名は捨てられ、表紙は元の題名に戻る。
    expect(document.querySelector(".archive-cover__title")?.textContent).toBe("北へ");
  });

  it("cancels the edit when focus has moved to its 保存 button, and returns focus to 編集", () => {
    const onClose = vi.fn();
    renderWithIntl(
      <ShelfInlineReader
        variant="sheet"
        title="北へ"
        pages={PAGES}
        shareHref={null}
        onClose={onClose}
        bookId="b1"
        editable
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "タイトルを編集できます" }));
    fireEvent.change(screen.getByRole("textbox", { name: "絵本のタイトル" }), {
      target: { value: "途中まで" },
    });
    const save = screen.getByRole("button", { name: "保存" });
    save.focus();
    expect(fireEvent.keyDown(save, { key: "Escape" })).toBe(false);

    expect(onClose).not.toHaveBeenCalled();
    expect(screen.queryByRole("textbox", { name: "絵本のタイトル" })).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "タイトルを編集できます" }));
  });

  it("does not close over an open edit when focus fell back to the reader itself", () => {
    const onClose = vi.fn();
    renderWithIntl(
      <ShelfInlineReader
        variant="sheet"
        title="北へ"
        pages={PAGES}
        shareHref={null}
        onClose={onClose}
        bookId="b1"
        editable
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "タイトルを編集できます" }));
    // A click on the page moves focus to the reader's section (tabIndex -1).
    const section = screen.getByTestId("shelf-inline-reader");
    section.focus();
    expect(fireEvent.keyDown(section, { key: "Escape" })).toBe(false);

    expect(onClose).not.toHaveBeenCalled();
    // The edit stays open (nothing typed is thrown away) until saved or cancelled.
    expect(screen.getByRole("textbox", { name: "絵本のタイトル" })).toBeTruthy();
  });

  it("keeps the edit while its save is still on the way", async () => {
    let finishSave: (response: Response) => void = () => undefined;
    vi.stubGlobal(
      "fetch",
      vi.fn(() => new Promise<Response>((resolve) => { finishSave = resolve; }))
    );
    renderWithIntl(
      <ShelfInlineReader
        variant="sheet"
        title="北へ"
        pages={PAGES}
        shareHref={null}
        onClose={vi.fn()}
        bookId="b1"
        editable
      />
    );
    fireEvent.click(screen.getByRole("button", { name: "タイトルを編集できます" }));
    const input = screen.getByRole("textbox", { name: "絵本のタイトル" });
    fireEvent.change(input, { target: { value: "審査を待つ題名" } });
    fireEvent.click(screen.getByRole("button", { name: "保存" }));

    fireEvent.keyDown(input, { key: "Escape" });
    expect(screen.getByRole("textbox", { name: "絵本のタイトル" })).toBeTruthy();

    finishSave(jsonResponse({ success: true, data: { title: "審査を待つ題名" } }));
    await vi.waitFor(() => expect(screen.queryByRole("textbox", { name: "絵本のタイトル" })).toBeNull());
    vi.unstubAllGlobals();
  });

  it("still closes the reader on Esc when nothing is being edited", () => {
    const onClose = vi.fn();
    renderWithIntl(
      <ShelfInlineReader variant="sheet" title="北へ" pages={PAGES} shareHref={null} onClose={onClose} />
    );
    fireEvent.keyDown(screen.getByTestId("shelf-inline-reader"), { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("has no close button of its own on the sheet (the sheet's とじる closes it)", () => {
    renderWithIntl(
      <ShelfInlineReader variant="sheet" title="北へ" pages={PAGES} shareHref="/share/u" onClose={vi.fn()} />
    );
    expect(screen.queryByTestId("shelf-inline-reader-close")).toBeNull();
    const shareLink = screen.getByRole("link", { name: "いいね・かんそう" });
    expect(shareLink.getAttribute("href")).toBe("/share/u");
    // 素の <a>: 共有ページは referrer で「← 本棚へもどる」を出す（shelfReferrer.ts）。
    expect(shareLink.getAttribute("rel")).toBeNull();
    expect(shareLink.getAttribute("target")).toBeNull();
  });
});

// 本文の「編集」は見開き（パソコン）にしか無く、スマホの 1 ページ表示では直せなかった。
describe("editing page text on a phone", () => {
  beforeEach(() => mockMatchMedia(true));
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  function openFirstPage() {
    act(() => {
      fireEvent.click(screen.getByRole("button", { name: "つぎ" }));
    });
  }

  it("lets the owner edit, save and cancel the text of the page being read", async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ success: true, data: {} }));
    vi.stubGlobal("fetch", fetchMock);
    const onPageSaved = vi.fn();
    renderWithIntl(
      <BookViewer title="北へ" pages={PAGES} showShareButton={false} bookId="b1" editable onPageSaved={onPageSaved} />
    );
    openFirstPage();
    expect(document.querySelector(".mobile-book-page")).toBeTruthy();

    const editButton = () => screen.getByRole("button", { name: "1ページ目の本文を編集できます" });
    // 「編集」だけでなく、何を直すのかを見える文字で言う（2026-12-05）。
    expect(editButton().textContent).toBe("本文を編集");
    fireEvent.click(editButton());
    const field = screen.getByRole("textbox", { name: "1ページ目の本文を編集できます" });
    expect((field as HTMLTextAreaElement).value).toBe("1ページ目の本文です。");

    // 取り消すと元の本文のまま。
    fireEvent.change(field, { target: { value: "やめる文" } });
    fireEvent.click(screen.getByRole("button", { name: "キャンセル" }));
    expect(screen.getByText("1ページ目の本文です。")).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();

    fireEvent.click(editButton());
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "スマホでなおした本文" } });
    fireEvent.click(screen.getByRole("button", { name: "保存" }));

    await vi.waitFor(() => expect(onPageSaved).toHaveBeenCalledWith("page-0", "スマホでなおした本文"));
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/books/b1/pages/page-0",
      expect.objectContaining({ method: "PATCH", body: JSON.stringify({ text: "スマホでなおした本文" }) })
    );
    expect(screen.getByText("スマホでなおした本文")).toBeTruthy();
  });

  it("does not turn the page while an edit is open", () => {
    renderWithIntl(<BookViewer title="北へ" pages={PAGES} showShareButton={false} bookId="b1" editable />);
    openFirstPage();
    fireEvent.click(screen.getByRole("button", { name: "1ページ目の本文を編集できます" }));

    expect((screen.getByRole("button", { name: "つぎ" }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: "まえ" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("shows no edit button to a reader who does not own the book", () => {
    renderWithIntl(<BookViewer title="北へ" pages={PAGES} showShareButton={false} />);
    openFirstPage();
    expect(screen.queryByRole("button", { name: /本文を編集/ })).toBeNull();
  });
});

describe("saving page text on the two-page spread", () => {
  beforeEach(() => mockMatchMedia(false));
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("cancels a page edit on Esc, and reports a saved page to the page around it", async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ success: true, data: {} }));
    vi.stubGlobal("fetch", fetchMock);
    const onPageSaved = vi.fn();
    renderWithIntl(
      <BookViewer
        title="北へ"
        pages={PAGES}
        showShareButton={false}
        bookId="b1"
        editable
        onPageSaved={onPageSaved}
      />
    );

    act(() => {
      fireEvent.click(screen.getByRole("button", { name: "つぎ" }));
    });
    fireEvent.click(screen.getByRole("button", { name: "1ページ目の本文を編集できます" }));
    const textarea = screen.getByRole("textbox");
    expect(fireEvent.keyDown(textarea, { key: "Escape" })).toBe(false);
    expect(screen.queryByRole("textbox")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "1ページ目の本文を編集できます" }));
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "なおした本文" } });
    fireEvent.click(screen.getByTitle("保存"));

    await vi.waitFor(() => expect(onPageSaved).toHaveBeenCalledWith("page-0", "なおした本文"));
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/books/b1/pages/page-0",
      expect.objectContaining({ method: "PATCH" })
    );
  });
});
