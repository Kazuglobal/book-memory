// @vitest-environment happy-dom
// 持ち主が、いま見ている絵（表紙・ページ）を自分の写真に替える／AI の絵にもどす（2026-11-19）。
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { renderWithIntl } from "@/test-utils/intl";
import BookViewer from "@/components/BookViewer";
import { fitWithin } from "@/lib/photoUpload";
import type { PageData } from "@/types";

const convert = vi.hoisted(() => vi.fn());

vi.mock("@/lib/photoUpload", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/photoUpload")>()),
  fileToUploadPng: convert,
}));

const PAGES: PageData[] = [0, 1, 2].map((pageIndex) => ({
  id: `page-${pageIndex}`,
  pageIndex,
  text: `${pageIndex + 1}ページ目の本文です。`,
  imagePath: `/api/books/b1/pages/page-${pageIndex}/image`,
  imageStatus: "completed",
}));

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

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

function pickPhoto() {
  const input = document.querySelector('input[type="file"]') as HTMLInputElement;
  const file = new File([new Uint8Array([1, 2, 3])], "family.jpg", { type: "image/jpeg" });
  fireEvent.change(input, { target: { files: [file] } });
  return file;
}

function openPanel() {
  fireEvent.click(screen.getByRole("button", { name: /写真に差し替え/ }));
}

describe("replacing a picture with your own photo", () => {
  const png = new Blob([new Uint8Array([0x89, 0x50])], { type: "image/png" });

  beforeEach(() => {
    mockPhone();
    convert.mockResolvedValue(png);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    convert.mockReset();
  });

  it("is offered to the owner only", () => {
    renderWithIntl(<BookViewer title="北へ" pages={PAGES} showShareButton={false} />);
    expect(screen.queryByRole("button", { name: /写真に差し替え/ })).toBeNull();
    cleanup();
    // bookId が無い（保存先が無い）ときも出さない。
    renderWithIntl(<BookViewer title="北へ" pages={PAGES} showShareButton={false} editable />);
    expect(screen.queryByRole("button", { name: /写真に差し替え/ })).toBeNull();
  });

  it("uploads a converted photo for the cover and shows it", async () => {
    const fetchMock = vi.fn(async () =>
      json({ success: true, data: { imagePath: "/api/books/b1/cover", uploaded: true } })
    );
    vi.stubGlobal("fetch", fetchMock);
    const onCoverImageChanged = vi.fn();
    renderWithIntl(
      <BookViewer
        title="北へ"
        pages={PAGES}
        showShareButton={false}
        bookId="b1"
        editable
        coverImagePath="/api/books/b1/cover"
        onCoverImageChanged={onCoverImageChanged}
      />
    );

    openPanel();
    expect(screen.getByRole("group", { name: "表紙を自分の写真にかえる" })).toBeTruthy();
    // 了承と、外部 AI に送ることの説明が出ている。まだ写真ではないので「もどす」は無い。
    expect(screen.getByText(/写っている人の了承を得た写真/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "AIの絵にもどす" })).toBeNull();

    const file = pickPhoto();
    await waitFor(() => expect(onCoverImageChanged).toHaveBeenCalledTimes(1));

    expect(convert).toHaveBeenCalledWith(file);
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/books/b1/cover",
      expect.objectContaining({ method: "PUT", headers: { "Content-Type": "image/png" }, body: png })
    );
    const change = onCoverImageChanged.mock.calls[0][0];
    expect(change.uploaded).toBe(true);
    // 同じ URL だと <img> が読み直さないので、印が付く。
    expect(change.imagePath).toMatch(/^\/api\/books\/b1\/cover\?v=\d+$/);
    expect(document.querySelector(".archive-cover__art")?.getAttribute("src")).toBe(change.imagePath);
    // 紙は閉じ、次に開くと「もどす」が出る。
    expect(screen.queryByRole("group", { name: "表紙を自分の写真にかえる" })).toBeNull();
    openPanel();
    expect(screen.getByRole("button", { name: "AIの絵にもどす" })).toBeTruthy();
  });

  it("targets the page being read, and can switch it back to the AI picture", async () => {
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) =>
      json({
        success: true,
        data:
          init?.method === "DELETE"
            ? { imagePath: "/api/books/b1/pages/page-0/image", uploaded: false }
            : { imagePath: "/api/books/b1/pages/page-0/image", uploaded: true },
      })
    );
    vi.stubGlobal("fetch", fetchMock);
    const onPageImageChanged = vi.fn();
    renderWithIntl(
      <BookViewer
        title="北へ"
        pages={PAGES}
        showShareButton={false}
        bookId="b1"
        editable
        onPageImageChanged={onPageImageChanged}
      />
    );
    act(() => {
      fireEvent.click(screen.getByRole("button", { name: "つぎ" }));
    });

    openPanel();
    expect(screen.getByRole("group", { name: "1ページ目の絵を自分の写真にかえる" })).toBeTruthy();
    pickPhoto();
    await waitFor(() => expect(onPageImageChanged).toHaveBeenCalledTimes(1));
    expect(fetchMock.mock.calls[0][0]).toBe("/api/books/b1/pages/page-0/image");
    expect(onPageImageChanged.mock.calls[0]).toEqual([
      "page-0",
      expect.objectContaining({ uploaded: true }),
    ]);

    openPanel();
    fireEvent.click(screen.getByRole("button", { name: "AIの絵にもどす" }));
    await waitFor(() => expect(onPageImageChanged).toHaveBeenCalledTimes(2));
    expect(fetchMock.mock.calls[1]).toEqual([
      "/api/books/b1/pages/page-0/image",
      expect.objectContaining({ method: "DELETE" }),
    ]);
    expect(onPageImageChanged.mock.calls[1][1].uploaded).toBe(false);
  });

  // 表紙とページは別々の絵。1 ページ目を写真にしても表紙は替わらない（2026-12-06）。
  it("leaves the cover alone when the first page gets a photo", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        json({ success: true, data: { imagePath: "/api/books/b1/pages/page-0/image", uploaded: true } })
      )
    );
    const onPageImageChanged = vi.fn();
    renderWithIntl(
      <BookViewer
        title="北へ"
        pages={PAGES}
        showShareButton={false}
        bookId="b1"
        editable
        coverImagePath={null}
        onPageImageChanged={onPageImageChanged}
      />
    );
    act(() => {
      fireEvent.click(screen.getByRole("button", { name: "つぎ" }));
    });
    openPanel();
    pickPhoto();
    await waitFor(() => expect(onPageImageChanged).toHaveBeenCalledTimes(1));

    act(() => {
      fireEvent.click(screen.getByRole("button", { name: "まえ" }));
    });
    expect(document.querySelector(".archive-cover__art")).toBeNull();
  });

  it("shows the server's reason and keeps the picture when the photo is refused", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => json({ success: false, error: "この写真は絵本に使えません。別の写真でお試しください" }, 403))
    );
    const onCoverImageChanged = vi.fn();
    renderWithIntl(
      <BookViewer
        title="北へ"
        pages={PAGES}
        showShareButton={false}
        bookId="b1"
        editable
        coverImagePath="/api/books/b1/cover"
        onCoverImageChanged={onCoverImageChanged}
      />
    );
    openPanel();
    pickPhoto();

    expect((await screen.findByRole("alert")).textContent).toContain("この写真は絵本に使えません");
    expect(onCoverImageChanged).not.toHaveBeenCalled();
    expect(document.querySelector(".archive-cover__art")?.getAttribute("src")).toBe("/api/books/b1/cover");
  });

  it("does not send anything when the photo cannot be read", async () => {
    const { PhotoUploadError } = await import("@/lib/photoUpload");
    convert.mockRejectedValue(new PhotoUploadError("unreadable"));
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    renderWithIntl(<BookViewer title="北へ" pages={PAGES} showShareButton={false} bookId="b1" editable />);
    openPanel();
    pickPhoto();

    expect((await screen.findByRole("alert")).textContent).toContain("この写真は読みこめませんでした");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  // 送っている間にめくると、結果の知らせが別のページの名前の下に出てしまう。
  it("holds the page while a photo is on its way", async () => {
    let finish: (response: Response) => void = () => undefined;
    vi.stubGlobal(
      "fetch",
      vi.fn(() => new Promise<Response>((resolve) => { finish = resolve; }))
    );
    renderWithIntl(
      <BookViewer title="北へ" pages={PAGES} showShareButton={false} bookId="b1" editable coverImagePath="/api/books/b1/cover" />
    );
    const next = () => screen.getByRole("button", { name: "つぎ" }) as HTMLButtonElement;
    expect(next().disabled).toBe(false);

    openPanel();
    pickPhoto();
    await waitFor(() => expect(next().disabled).toBe(true));
    // 紙は開いたまま（結果を待っている）。Esc でも閉じない。
    expect(screen.getByRole("status").textContent).toContain("写真を確認しています");
    fireEvent.keyDown(screen.getByRole("button", { name: "送っています…" }), { key: "Escape" });
    expect(screen.getByRole("group", { name: "表紙を自分の写真にかえる" })).toBeTruthy();

    await act(async () => {
      finish(json({ success: true, data: { imagePath: "/api/books/b1/cover", uploaded: true } }));
    });
    await waitFor(() => expect(next().disabled).toBe(false));
  });

  it("closes only its own panel on Esc", () => {
    const outer = vi.fn();
    renderWithIntl(
      // eslint-disable-next-line jsx-a11y/no-static-element-interactions
      <div onKeyDown={outer}>
        <BookViewer title="北へ" pages={PAGES} showShareButton={false} bookId="b1" editable />
      </div>
    );
    openPanel();
    const choose = screen.getByRole("button", { name: "写真をえらぶ" });
    expect(fireEvent.keyDown(choose, { key: "Escape" })).toBe(false);

    expect(screen.queryByRole("button", { name: "写真をえらぶ" })).toBeNull();
    expect(outer).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: /写真に差し替え/ }));
  });
});

describe("fitWithin", () => {
  it("shrinks to the long edge and never enlarges", () => {
    expect(fitWithin(4032, 3024, 1536)).toEqual({ width: 1536, height: 1152 });
    expect(fitWithin(3024, 4032, 1536)).toEqual({ width: 1152, height: 1536 });
    expect(fitWithin(800, 600, 1536)).toEqual({ width: 800, height: 600 });
  });
});
