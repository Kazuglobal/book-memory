// @vitest-environment happy-dom
// 持ち主の絵本ページ（/book）は本棚と同じ開き方をする: 表紙の場面 → 押すと詳細の紙が
// 広がる → 「よむ」でその上で読む → 閉じると ▶ へ戻る（2026-11-19）。
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { renderWithIntl } from "@/test-utils/intl";
import OwnerBookView, { type OwnerBook } from "@/components/ownerBook/OwnerBookView";
import type { PageData } from "@/types";

const readerProps = vi.hoisted(() => [] as Array<Record<string, unknown>>);
// リーダーがマウントされた回数（描画の回数ではなく）。
const readerMounts = vi.hoisted(() => ({ count: 0 }));
const routerRefresh = vi.hoisted(() => vi.fn());

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: routerRefresh }),
}));

// 読書の画面（BookViewer）は別にテストしている。ここでは何を渡したかだけを見る。
vi.mock("@/components/shelf3d/ShelfInlineReader", () => ({
  default: (
    props: Record<string, unknown> & {
      onClose(): void;
      onTitleSaved?(title: string): void;
      onPageSaved?(pageId: string, text: string): void;
      onPageImageChanged?(pageId: string, change: { imagePath: string | null; uploaded: boolean }): void;
      onCoverImageChanged?(change: { imagePath: string | null; uploaded: boolean }): void;
    }
  ) => {
    readerProps.push(props);
    React.useEffect(() => {
      readerMounts.count += 1;
    }, []);
    return (
      <section data-testid="shelf-inline-reader">
        <button type="button" onClick={() => props.onTitleSaved?.("なおした題名")}>
          reader-rename
        </button>
        <button type="button" onClick={() => props.onPageSaved?.("p1", "なおした2ページ目")}>
          reader-save-page
        </button>
        <button
          type="button"
          onClick={() => props.onCoverImageChanged?.({ imagePath: "/api/books/x/cover?v=2", uploaded: true })}
        >
          reader-change-cover
        </button>
        <button
          type="button"
          onClick={() => props.onPageImageChanged?.("p1", { imagePath: "/api/books/x/pages/p1/image?v=3", uploaded: true })}
        >
          reader-change-page
        </button>
        <button type="button" onClick={props.onClose}>
          reader-close
        </button>
      </section>
    );
  },
}));

// 共有の設定（ShareDialog）は別にテストしている。ここでは「変わった」ときの追従だけを見る。
vi.mock("@/components/ShareDialog", () => ({
  default: ({ onChange }: { onChange?(link: { uuid: string; isPublic: boolean }): void }) => (
    <div>
      <button type="button" onClick={() => onChange?.({ uuid: "uuid-shared", isPublic: false })}>
        share-make-private
      </button>
      <button type="button" onClick={() => onChange?.({ uuid: "uuid-shared", isPublic: true })}>
        share-make-public
      </button>
    </div>
  ),
}));

const BOOK: OwnerBook = {
  id: "clxownerbookabcdefghijk1",
  title: "マウンドを降りて、見つけた景色",
  authorName: "太郎",
  illustrationStyle: "storybook",
  status: "completed",
  createdAt: "2026-05-02T00:00:00.000Z",
  coverImagePath: "/api/books/clxownerbookabcdefghijk1/cover",
  publicShareUuid: "770e8400-e29b-41d4-a716-446655440000",
};

const PAGES: PageData[] = [
  { id: "p0", pageIndex: 0, text: "あの頃、僕の視界はいつもまっすぐ前だけを向いていた。", imagePath: null, imageStatus: "completed" },
  { id: "p1", pageIndex: 1, text: "2ページ目", imagePath: null, imageStatus: "completed" },
];

function mockMatchMedia() {
  // 動きを減らす設定: 紙の広がり・畳みが 1ms で終わる。
  window.matchMedia = vi.fn((query: string) => ({
    matches: query.includes("prefers-reduced-motion"),
    media: query,
    onchange: null,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
}

function renderOwner(props: Partial<React.ComponentProps<typeof OwnerBookView>> = {}) {
  return renderWithIntl(
    <OwnerBookView
      book={BOOK}
      pages={PAGES}
      editable
      volumeLabel="02"
      shelfName="3年B組 同窓会"
      share={{ existingUuid: BOOK.publicShareUuid, existingIsPublic: true }}
      shelfCta={<p>shelf call to action</p>}
      {...props}
    >
      <p>below the hero</p>
    </OwnerBookView>
  );
}

async function openAndRead() {
  fireEvent.click(screen.getByTestId("owner-book-open"));
  await waitFor(() =>
    expect((screen.getByTestId("shelf-archive-read") as HTMLButtonElement).disabled).toBe(false)
  );
  fireEvent.click(screen.getByTestId("shelf-archive-read"));
}

async function closeSheet() {
  fireEvent.click(screen.getByText("reader-close"));
  await waitFor(() => expect(sheet().hasAttribute("open")).toBe(false));
}

function sheet() {
  return screen.getByTestId("shelf-archive-sheet");
}

describe("OwnerBookView", () => {
  beforeEach(() => {
    mockMatchMedia();
    readerProps.length = 0;
    routerRefresh.mockClear();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("stands the book up like the shelf: cover, volume tag, title and the way to open it", () => {
    renderOwner();

    expect(screen.getByRole("heading", { level: 1, name: BOOK.title })).toBeTruthy();
    expect(screen.getByText("No.02 / 太郎")).toBeTruthy();
    expect(screen.getByText("3年B組 同窓会")).toBeTruthy();
    expect(screen.getByRole("button", { name: `『${BOOK.title}』をひらく` })).toBeTruthy();
    // 表紙は本棚と同じ作り（札・題箋）。飾りなので読み上げからは外す。
    const cover = screen.getByTestId("owner-book-cover");
    expect(cover.getAttribute("aria-hidden")).toBe("true");
    expect(cover.querySelector(".archive-cover__badge")?.textContent).toBe("No.02");
    expect(cover.querySelector("img")?.getAttribute("src")).toBe(BOOK.coverImagePath);
    // 下に並べるもの（本棚への導線・共有・作り直し）と、マイライブラリへの道。
    // 見出しは h1（題名）→ h2（設定）→ 各カードの h3 の順になる。
    expect(screen.getByText("shelf call to action")).toBeTruthy();
    expect(screen.getByText("share-make-private")).toBeTruthy();
    expect(screen.getByText("below the hero")).toBeTruthy();
    expect(screen.getByRole("heading", { level: 2, name: "この絵本の設定" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "マイライブラリ" }).getAttribute("href")).toBe("/library");
  });

  it("does not offer share settings on a read-only view", () => {
    renderOwner({ editable: false });
    expect(screen.queryByText("share-make-private")).toBeNull();
  });

  it("leaves the volume tag off a book that is not on a shelf", () => {
    renderOwner({ volumeLabel: null, shelfName: null });

    expect(screen.getByTestId("owner-book-cover").querySelector(".archive-cover__badge")).toBeNull();
    // 題名の下の行は名前だけ（題箋の名前と合わせて 2 か所）。
    expect(screen.queryByText(/No\./)).toBeNull();
    expect(screen.getAllByText("太郎", { selector: "p" })).toHaveLength(2);
    expect(screen.getByText("おもいでの一冊")).toBeTruthy();
  });

  it("opens the details from the play button, then reads the book on the same sheet", async () => {
    renderOwner();

    fireEvent.click(screen.getByTestId("owner-book-open"));
    expect(sheet().hasAttribute("open")).toBe(true);
    expect(within(sheet()).getByRole("heading", { level: 2, name: BOOK.title })).toBeTruthy();
    await waitFor(() =>
      expect(screen.getByTestId("shelf-archive-excerpt").textContent).toContain("あの頃、僕の視界は")
    );
    expect(within(sheet()).getByText("No.02 / 太郎")).toBeTruthy();
    // 持ち主のページでは、いいね・かんそうの数も「除名」も出さない。
    expect(within(sheet()).queryByText("いいね")).toBeNull();
    expect(within(sheet()).queryByRole("button", { name: "除名" })).toBeNull();

    fireEvent.click(screen.getByTestId("shelf-archive-read"));
    expect(screen.getByTestId("shelf-inline-reader")).toBeTruthy();
    expect(readerProps.at(-1)).toMatchObject({
      variant: "sheet",
      title: BOOK.title,
      bookId: BOOK.id,
      editable: true,
      coverImagePath: BOOK.coverImagePath,
      authorName: "太郎",
      volumeLabel: "02",
      shareHref: `/share/${BOOK.publicShareUuid}`,
    });
  });

  it("opens the details from the cover itself", () => {
    renderOwner();
    fireEvent.click(screen.getByTestId("owner-book-cover"));
    expect(sheet().hasAttribute("open")).toBe(true);
  });

  it("keeps the hero title in step when the owner renames the book while reading", async () => {
    renderOwner();
    fireEvent.click(screen.getByTestId("owner-book-open"));
    await waitFor(() => expect((screen.getByTestId("shelf-archive-read") as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByTestId("shelf-archive-read"));

    fireEvent.click(screen.getByText("reader-rename"));
    expect(screen.getByRole("heading", { level: 1, name: "なおした題名" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "『なおした題名』をひらく" })).toBeTruthy();
  });

  it("reopens the reader with the text the owner saved, not the text the page loaded with", async () => {
    renderOwner();
    await openAndRead();
    expect((readerProps.at(-1)?.pages as PageData[])[1].text).toBe("2ページ目");

    fireEvent.click(screen.getByText("reader-save-page"));
    await closeSheet();
    await openAndRead();

    expect((readerProps.at(-1)?.pages as PageData[])[1].text).toBe("なおした2ページ目");
  });

  it("keeps a photo the owner swapped in: on the hero cover and when the reader is reopened", async () => {
    renderOwner();
    await openAndRead();
    expect(readerProps.at(-1)?.coverUploaded).toBe(false);

    fireEvent.click(screen.getByText("reader-change-cover"));
    fireEvent.click(screen.getByText("reader-change-page"));
    await closeSheet();

    expect(screen.getByTestId("owner-book-cover").querySelector("img")?.getAttribute("src")).toBe(
      "/api/books/x/cover?v=2"
    );
    await openAndRead();
    const reopened = readerProps.at(-1)!;
    expect(reopened.coverImagePath).toBe("/api/books/x/cover?v=2");
    expect(reopened.coverUploaded).toBe(true);
    expect((reopened.pages as PageData[])[1]).toMatchObject({
      imagePath: "/api/books/x/pages/p1/image?v=3",
      imageUploaded: true,
    });
  });

  it("follows the share settings: a private book loses its share link, a public one gets it back", async () => {
    renderOwner();
    fireEvent.click(screen.getByText("share-make-private"));
    expect(routerRefresh).toHaveBeenCalledTimes(1);

    await openAndRead();
    expect(readerProps.at(-1)?.shareHref).toBeNull();
    await closeSheet();

    fireEvent.click(screen.getByText("share-make-public"));
    await openAndRead();
    expect(readerProps.at(-1)?.shareHref).toBe("/share/uuid-shared");
  });

  it("shows the opening page of a private book instead of claiming its link is being prepared", async () => {
    renderOwner({ book: { ...BOOK, publicShareUuid: null }, volumeLabel: null, shelfName: null });
    fireEvent.click(screen.getByTestId("owner-book-open"));

    await waitFor(() =>
      expect(screen.getByTestId("shelf-archive-excerpt").textContent).toContain("あの頃、僕の視界は")
    );
    expect(within(sheet()).queryByText("公開リンクを準備中")).toBeNull();
    expect((screen.getByTestId("shelf-archive-read") as HTMLButtonElement).disabled).toBe(false);
  });

  it("recovers when the browser closes the sheet by itself", async () => {
    renderOwner();
    fireEvent.click(screen.getByTestId("owner-book-open"));
    expect(sheet().hasAttribute("open")).toBe(true);
    expect(document.body.style.overflow).toBe("hidden");

    // Chrome closes a modal dialog itself when a second Esc's cancel cannot be
    // stopped. That close does not go through the sheet's own folding close.
    act(() => {
      (sheet() as HTMLDialogElement).close();
    });

    await waitFor(() => expect(document.body.style.overflow).toBe(""));
    fireEvent.click(screen.getByTestId("owner-book-open"));
    expect(sheet().hasAttribute("open")).toBe(true);
    expect(within(sheet()).getByRole("heading", { level: 2, name: BOOK.title })).toBeTruthy();
  });

  // 2026-12-05 の要望: タイトルと本文を「どこで、どうやって」直せるかが分からなかった
  // （直せるのはリーダーの中だけで、最初の画面から 3 段奥）。最初の画面で言い、直接開く。
  it("says on the first screen where the title and text are edited, and opens the reader straight away", async () => {
    renderOwner();

    expect(
      screen.getByText("ひらいた絵本の、表紙の「タイトルを編集」と各ページの「本文を編集」で直せます。")
    ).toBeTruthy();
    // 表紙を縮めて案内を 1 画面目に入れる印（ownerBook.module.css）。
    expect(screen.getByTestId("owner-book").getAttribute("data-editable")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "タイトル・本文を編集する" }));

    expect(sheet().hasAttribute("open")).toBe(true);
    // 詳細（「この絵本をよむ」）を飛ばして、編集できるリーダーが開く。
    await waitFor(() => expect(screen.getByTestId("shelf-inline-reader")).toBeTruthy());
    expect(screen.queryByTestId("shelf-archive-read")).toBeNull();
    expect(readerProps.at(-1)).toMatchObject({ bookId: BOOK.id, editable: true });
  });

  it("returns focus to the edit button when the reader opened from it closes, and opens the details next time from ▶", async () => {
    renderOwner();
    fireEvent.click(screen.getByTestId("owner-book-edit"));
    await waitFor(() => expect(screen.getByTestId("shelf-inline-reader")).toBeTruthy());

    await closeSheet();
    expect(document.activeElement).toBe(screen.getByTestId("owner-book-edit"));

    fireEvent.click(screen.getByTestId("owner-book-open"));
    await waitFor(() =>
      expect((screen.getByTestId("shelf-archive-read") as HTMLButtonElement).disabled).toBe(false)
    );
    expect(screen.queryByTestId("shelf-inline-reader")).toBeNull();
  });

  // Codex review of PR #39: the sheet kept the last opening's "ready" pages after it
  // closed. Reopening the same book from the edit button drew the reader from those
  // stale pages, the load effect then set "loading" (back to the details), and the
  // reader mounted a second time when the pages came back.
  it("mounts the reader once when the same book is opened from the edit button again", async () => {
    renderOwner();
    fireEvent.click(screen.getByTestId("owner-book-edit"));
    await waitFor(() => expect(screen.getByTestId("shelf-inline-reader")).toBeTruthy());
    await closeSheet();

    readerMounts.count = 0;
    fireEvent.click(screen.getByTestId("owner-book-edit"));
    await waitFor(() => expect(screen.getByTestId("shelf-inline-reader")).toBeTruthy());
    // Let any late state change (a second mount) happen before counting.
    await act(async () => {
      await Promise.resolve();
    });

    expect(readerMounts.count).toBe(1);
    expect(screen.getByTestId("shelf-inline-reader")).toBeTruthy();
  });

  it("tells the owner on the details that reading is where the title and text are edited", async () => {
    renderOwner();
    fireEvent.click(screen.getByTestId("owner-book-open"));

    expect(within(sheet()).getByTestId("shelf-archive-edit-hint").textContent).toBe(
      "「この絵本をよむ」でひらくと、タイトルと本文を編集できます。"
    );
  });

  it("offers no editing on a read-only view", () => {
    renderOwner({ editable: false });

    expect(screen.queryByRole("button", { name: "タイトル・本文を編集する" })).toBeNull();
    expect(screen.getByTestId("owner-book").hasAttribute("data-editable")).toBe(false);
    fireEvent.click(screen.getByTestId("owner-book-open"));
    expect(screen.queryByTestId("shelf-archive-edit-hint")).toBeNull();
  });

  it("closes back to the play button", async () => {
    renderOwner();
    fireEvent.click(screen.getByTestId("owner-book-cover"));
    await waitFor(() => expect((screen.getByTestId("shelf-archive-read") as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByTestId("shelf-archive-read"));

    fireEvent.click(screen.getByText("reader-close"));
    await waitFor(() => expect(sheet().hasAttribute("open")).toBe(false));
    expect(document.activeElement).toBe(screen.getByTestId("owner-book-open"));
  });
});
