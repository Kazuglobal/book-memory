// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { renderWithIntl } from "@/test-utils/intl";
import ShelfArchive from "@/components/shelfArchive/ShelfArchive";
import { orderShelfBooks, type ArchiveBook } from "@/components/shelfArchive/types";

const readerRenders = vi.hoisted(
  () => [] as Array<{ title: string; pageIds: string[]; uploaded: Record<string, boolean | undefined> }>
);

// 読書の画面（BookViewer）は別にテストしている。ここでは「開けたか」と
// 「どの本のページで描かれたか」だけを見る。
vi.mock("@/components/shelf3d/ShelfInlineReader", () => ({
  default: ({
    title,
    pages,
    onClose,
  }: {
    title: string;
    pages: Array<{ id: string; imageUploaded?: boolean }>;
    onClose(): void;
  }) => {
    readerRenders.push({
      title,
      pageIds: pages.map((page) => page.id),
      uploaded: Object.fromEntries(pages.map((page) => [page.id, page.imageUploaded])),
    });
    return (
      <section data-testid="shelf-inline-reader">
        <p>
          {title} / {pages.length}
        </p>
        <button type="button" onClick={onClose}>
          reader-close
        </button>
      </section>
    );
  },
}));

const BOOKS: ArchiveBook[] = [
  {
    id: "book_new",
    title: "夕暮れの体育館",
    authorName: "佐藤花子",
    isLatest: true,
    illustrationStyle: "storybook",
    status: "completed",
    createdAt: "2026-05-02T00:00:00.000Z",
    coverImagePath: "/api/books/book_new/cover",
    likeCount: 7,
    commentCount: 3,
    publicShareUuid: "share-new",
  },
  {
    id: "book_old",
    title: "はじめての遠足",
    authorName: null,
    isLatest: true,
    illustrationStyle: "watercolor",
    status: "completed",
    createdAt: "2026-04-01T00:00:00.000Z",
    coverImagePath: null,
    likeCount: 1,
    commentCount: 0,
    publicShareUuid: null,
  },
  {
    id: "book_latest",
    title: "商店街のラムネ",
    authorName: "高橋健",
    isLatest: true,
    illustrationStyle: "showa_retro",
    status: "completed",
    createdAt: "2026-05-20T00:00:00.000Z",
    coverImagePath: "/api/books/book_latest/cover",
    likeCount: 0,
    commentCount: 0,
    publicShareUuid: "share-latest",
  },
];

const SHARE_RESPONSE = {
  success: true,
  data: {
    uuid: "share-new",
    isPublic: true,
    expiresAt: "2099-01-01T00:00:00.000Z",
    book: {
      id: "book_new",
      title: "夕暮れの体育館",
      authorName: "佐藤花子",
      illustrationStyle: "storybook",
      status: "completed",
      createdAt: "2026-05-02T00:00:00.000Z",
      pages: [
        { id: "p1", pageIndex: 1, text: "2ページ目", imagePath: null, imageStatus: "completed", imageUploaded: false },
        {
          id: "p0",
          pageIndex: 0,
          text: "体育館のうしろの扉から、夕陽が差しこんでいました。",
          imagePath: null,
          imageStatus: "completed",
          imageUploaded: true,
        },
      ],
    },
  },
};

function mockMatchMedia(reduced: boolean) {
  window.matchMedia = vi.fn((query: string) => ({
    matches: reduced && query.includes("prefers-reduced-motion"),
    media: query,
    onchange: null,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
}

function isDisabled(element: HTMLElement): boolean {
  return (element as HTMLButtonElement).disabled;
}

function textOf(element: HTMLElement): string {
  return element.textContent ?? "";
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function renderShelf(props: Partial<React.ComponentProps<typeof ShelfArchive>> = {}) {
  return renderWithIntl(
    <ShelfArchive
      shelfName="同期会 2026"
      books={BOOKS}
      joinHref="/join/token?from=shelf"
      shareUuid="shelf-uuid"
      {...props}
    />
  );
}

describe("ShelfArchive (curved shelf)", () => {
  beforeEach(() => {
    // 動きを減らす設定にすると、ばねを待たずに1フレームで目標へ着く。
    mockMatchMedia(true);
    window.localStorage.clear();
    readerRenders.length = 0;
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("numbers books oldest first and starts on the middle volume", () => {
    expect(orderShelfBooks(BOOKS).map((book) => book.id)).toEqual(["book_old", "book_new", "book_latest"]);

    renderShelf();

    expect(textOf(screen.getByRole("heading", { level: 1 }))).toContain("同期会 2026");
    const caption = screen.getByTestId("shelf-archive-caption");
    expect(within(caption).getByText("夕暮れの体育館")).toBeTruthy();
    expect(within(caption).getByText(/No\.02 \/ 佐藤花子/)).toBeTruthy();
    expect(isDisabled(screen.getByTestId("shelf-archive-next"))).toBe(false);
    expect(isDisabled(screen.getByTestId("shelf-archive-prev"))).toBe(false);
    expect((screen.getByRole("slider")).getAttribute("aria-valuenow")).toBe("2");
    expect((screen.getByRole("slider")).getAttribute("aria-valuemax")).toBe("3");
    expect((screen.getByRole("link", { name: /絵本をくわえる/ })).getAttribute("href")).toBe("/join/token?from=shelf");
  });

  it("browses with the arrow buttons and the keyboard, and stops at both ends", async () => {
    renderShelf();

    fireEvent.click(screen.getByTestId("shelf-archive-prev"));
    await waitFor(() =>
      expect(textOf(screen.getByTestId("shelf-archive-announce"))).toContain("はじめての遠足 を選んでいます")
    );
    expect((screen.getByRole("slider")).getAttribute("aria-valuenow")).toBe("1");
    expect(isDisabled(screen.getByTestId("shelf-archive-prev"))).toBe(true);
    // 名前の無い本は「匿名」と出す。
    expect(within(screen.getByTestId("shelf-archive-caption")).getByText(/No\.01 \/ 匿名/)).toBeTruthy();

    fireEvent.keyDown(screen.getByTestId("shelf-archive-stage"), { key: "End" });
    await waitFor(() => expect((screen.getByRole("slider")).getAttribute("aria-valuenow")).toBe("3"));
    expect(isDisabled(screen.getByTestId("shelf-archive-next"))).toBe(true);

    // 端を越えて送っても、最後の巻に留まる。
    fireEvent.keyDown(screen.getByTestId("shelf-archive-stage"), { key: "ArrowRight" });
    fireEvent.keyDown(screen.getByRole("slider"), { key: "Home" });
    await waitFor(() => expect((screen.getByRole("slider")).getAttribute("aria-valuenow")).toBe("1"));
  });

  it("opens the detail sheet, shows the opening page and reads the book in place", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(jsonResponse(SHARE_RESPONSE));
    renderShelf();

    fireEvent.click(screen.getByTestId("shelf-archive-open"));

    const sheet = screen.getByTestId("shelf-archive-sheet");
    expect(within(sheet).getByRole("heading", { name: "夕暮れの体育館" })).toBeTruthy();
    await waitFor(() =>
      expect(textOf(screen.getByTestId("shelf-archive-excerpt"))).toContain(
        "体育館のうしろの扉から、夕陽が差しこんでいました。"
      )
    );
    expect(fetchMock).toHaveBeenCalledWith("/api/share/share-new", { cache: "no-store" });
    expect(within(sheet).getByText("2ページ")).toBeTruthy();
    expect(within(sheet).getByText("佐藤花子さんの思い出から生まれた絵本")).toBeTruthy();

    fireEvent.click(screen.getByTestId("shelf-archive-read"));
    expect(textOf(screen.getByTestId("shelf-inline-reader"))).toContain("夕暮れの体育館 / 2");
    expect(window.localStorage.getItem("ehon_read_books")).toContain("book_new");

    // 読み終えて閉じると、棚へ戻る。
    fireEvent.click(screen.getByText("reader-close"));
    await waitFor(() => expect(screen.queryByTestId("shelf-inline-reader")).toBeNull());
    expect(within(screen.getByTestId("shelf-archive-sheet")).queryByRole("heading")).toBeNull();
  });

  // 共有ページの「← 本棚へもどる」は document.referrer で本棚から来たことを知る
  // （shelfReferrer.ts）。本棚から共有ページへのリンクは、referrer を送る素の <a> のまま。
  it("links to the share page with a plain link that keeps the referrer", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(jsonResponse(SHARE_RESPONSE));
    renderShelf();
    fireEvent.click(screen.getByTestId("shelf-archive-open"));

    const link = within(screen.getByTestId("shelf-archive-sheet")).getByRole("link", {
      name: "いいね・かんそう",
    });
    expect(link.getAttribute("href")).toBe("/share/share-new");
    expect(link.getAttribute("rel")).toBeNull();
    expect(link.getAttribute("target")).toBeNull();
  });

  // 写真のページは、リーダーが切り抜かずに全体を見せる。本棚の「よむ」でもそれが届くこと。
  it("tells the reader which page pictures are the owner's photos", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(jsonResponse(SHARE_RESPONSE));
    renderShelf();

    fireEvent.click(screen.getByTestId("shelf-archive-open"));
    await waitFor(() => expect(screen.getByTestId("shelf-archive-read").hasAttribute("disabled")).toBe(false));
    fireEvent.click(screen.getByTestId("shelf-archive-read"));

    expect(screen.getByTestId("shelf-inline-reader")).toBeTruthy();
    expect(readerRenders.at(-1)!.uploaded).toEqual({ p0: true, p1: false });
  });

  it("starts from the details, never a stale reader, when a sheet is reopened after reading", async () => {
    const LATEST_RESPONSE = {
      ...SHARE_RESPONSE,
      data: {
        ...SHARE_RESPONSE.data,
        uuid: "share-latest",
        book: {
          ...SHARE_RESPONSE.data.book,
          id: "book_latest",
          title: "商店街のラムネ",
          pages: [{ id: "l0", pageIndex: 0, text: "ラムネの瓶が光っていた。", imagePath: null, imageStatus: "completed" }],
        },
      },
    };
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) =>
      jsonResponse(String(input).endsWith("share-latest") ? LATEST_RESPONSE : SHARE_RESPONSE)
    );
    renderShelf();

    // 中央の本を読んで、閉じる。
    fireEvent.click(screen.getByTestId("shelf-archive-open"));
    await waitFor(() => expect(isDisabled(screen.getByTestId("shelf-archive-read"))).toBe(false));
    fireEvent.click(screen.getByTestId("shelf-archive-read"));
    fireEvent.click(screen.getByText("reader-close"));
    await waitFor(() => expect(screen.queryByTestId("shelf-inline-reader")).toBeNull());

    // 次の本へ送って開く。前の本のページでリーダーが描かれてはいけない。
    readerRenders.length = 0;
    fireEvent.click(screen.getByTestId("shelf-archive-next"));
    await waitFor(() => expect((screen.getByRole("slider")).getAttribute("aria-valuenow")).toBe("3"));
    fireEvent.click(screen.getByTestId("shelf-archive-open"));

    const sheet = screen.getByTestId("shelf-archive-sheet");
    expect(within(sheet).getByRole("heading", { name: "商店街のラムネ" })).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByTestId("shelf-archive-sheet-close"));
    await waitFor(() => expect(textOf(screen.getByTestId("shelf-archive-excerpt"))).toContain("ラムネの瓶"));
    expect(readerRenders).toEqual([]);

    // 同じ本を開き直しても、詳細から始まる。
    fireEvent.click(screen.getByTestId("shelf-archive-read"));
    expect(readerRenders.at(-1)).toMatchObject({ title: "商店街のラムネ", pageIds: ["l0"] });
    fireEvent.click(screen.getByText("reader-close"));
    await waitFor(() => expect(screen.queryByTestId("shelf-inline-reader")).toBeNull());
    readerRenders.length = 0;
    fireEvent.click(screen.getByTestId("shelf-archive-open"));
    expect(within(screen.getByTestId("shelf-archive-sheet")).getByRole("heading", { name: "商店街のラムネ" })).toBeTruthy();
    expect(readerRenders).toEqual([]);
  });

  it("names the sheet by the book and the close button by its visible label", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(jsonResponse(SHARE_RESPONSE));
    renderShelf();

    fireEvent.click(screen.getByTestId("shelf-archive-open"));
    const sheet = screen.getByTestId("shelf-archive-sheet");
    expect(sheet.getAttribute("aria-label")).toBe("夕暮れの体育館");
    expect(within(sheet).getByRole("button", { name: "とじる / CLOSE" })).toBeTruthy();

    // リーダーに切り替えても、ダイアログの名前は消えない。
    await waitFor(() => expect(isDisabled(screen.getByTestId("shelf-archive-read"))).toBe(false));
    fireEvent.click(screen.getByTestId("shelf-archive-read"));
    expect(sheet.getAttribute("aria-label")).toBe("夕暮れの体育館");
  });

  it("checks the share again when the same book is reopened", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(jsonResponse(SHARE_RESPONSE))
      .mockResolvedValueOnce(new Response(JSON.stringify({ success: false, error: "非公開に変更されました" }), {
        status: 403, headers: { "content-type": "application/json" },
      }));
    renderShelf();

    fireEvent.click(screen.getByTestId("shelf-archive-open"));
    await waitFor(() => expect(isDisabled(screen.getByTestId("shelf-archive-read"))).toBe(false));
    fireEvent.click(screen.getByTestId("shelf-archive-sheet-close"));
    await waitFor(() =>
      expect(within(screen.getByTestId("shelf-archive-sheet")).queryByRole("heading")).toBeNull()
    );

    fireEvent.click(screen.getByTestId("shelf-archive-open"));
    await screen.findByText("非公開に変更されました");
    expect(isDisabled(screen.getByTestId("shelf-archive-read"))).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("explains a book whose share link is not ready instead of failing silently", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch");
    renderShelf();

    fireEvent.click(screen.getByTestId("shelf-archive-prev"));
    await waitFor(() => expect((screen.getByRole("slider")).getAttribute("aria-valuenow")).toBe("1"));
    fireEvent.click(screen.getByTestId("shelf-archive-open"));

    await waitFor(() => expect(textOf(screen.getByTestId("shelf-archive-excerpt"))).toContain("公開リンクを準備中"));
    expect(isDisabled(screen.getByTestId("shelf-archive-read"))).toBe(true);
    expect(within(screen.getByTestId("shelf-archive-sheet")).getByText("ある人の思い出から生まれた絵本")).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("shows a load error with a retry when the share API fails", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response("<html>502</html>", { status: 502, headers: { "content-type": "text/html" } }))
      .mockResolvedValueOnce(jsonResponse(SHARE_RESPONSE));
    renderShelf();

    fireEvent.click(screen.getByTestId("shelf-archive-open"));
    const alert = await screen.findByRole("alert");
    expect(textOf(alert)).toContain("この絵本を開けませんでした");

    fireEvent.click(within(alert).getByRole("button", { name: "もう一度ためす" }));
    await waitFor(() => expect(isDisabled(screen.getByTestId("shelf-archive-read"))).toBe(false));
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("lets the organizer take a book off the shelf from the sheet", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      if (init?.method === "DELETE") {
        return jsonResponse({ success: true });
      }
      return jsonResponse(SHARE_RESPONSE);
    });
    renderShelf({ isOwner: true, shelfId: "shelf_1" });

    fireEvent.click(screen.getByTestId("shelf-archive-open"));
    const sheet = screen.getByTestId("shelf-archive-sheet");
    fireEvent.click(within(sheet).getByRole("button", { name: "除名" }));
    fireEvent.click(within(sheet).getByRole("button", { name: "外す" }));

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith("/api/shelves/shelf_1/books/book_new", { method: "DELETE" })
    );
    // 外した本の位置には次の巻が詰めて入り、巻数も付け直される。
    await waitFor(() =>
      expect(within(screen.getByTestId("shelf-archive-caption")).getByText("商店街のラムネ")).toBeTruthy()
    );
    expect(within(screen.getByTestId("shelf-archive-caption")).getByText(/No\.02 \/ 高橋健/)).toBeTruthy();
    expect((screen.getByRole("slider")).getAttribute("aria-valuemax")).toBe("2");
    expect(screen.queryByText("夕暮れの体育館", { selector: "[data-testid='shelf-archive-caption'] *" })).toBeNull();
  });

  it("keeps the shelf name and an invitation when the organizer removes the last book", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) =>
      init?.method === "DELETE" ? jsonResponse({ success: true }) : jsonResponse(SHARE_RESPONSE)
    );
    renderShelf({ books: [BOOKS[0]], isOwner: true, shelfId: "shelf_1" });

    fireEvent.click(screen.getByTestId("shelf-archive-open"));
    const sheet = screen.getByTestId("shelf-archive-sheet");
    fireEvent.click(within(sheet).getByRole("button", { name: "除名" }));
    fireEvent.click(within(sheet).getByRole("button", { name: "外す" }));

    const empty = await screen.findByTestId("shelf-archive-empty");
    expect(within(empty).getByRole("heading", { level: 1 }).textContent).toBe("同期会 2026");
    expect(textOf(empty)).toContain("まだ絵本がありません");
    expect(within(empty).getByRole("link", { name: "絵本をくわえる" }).getAttribute("href")).toBe("/join/token?from=shelf");
    await waitFor(() => expect(document.activeElement).toBe(empty));
  });

  it("leaves another book's sheet alone when a slow removal finishes", async () => {
    let finishDelete: (response: Response) => void = () => undefined;
    vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
      if (init?.method === "DELETE") {
        return new Promise<Response>((resolve) => {
          finishDelete = resolve;
        });
      }
      return Promise.resolve(jsonResponse(SHARE_RESPONSE));
    });
    renderShelf({ isOwner: true, shelfId: "shelf_1" });

    // 中央の本の除名を確定してから、応答を待たずに閉じて、別の本を開く。
    fireEvent.click(screen.getByTestId("shelf-archive-open"));
    fireEvent.click(within(screen.getByTestId("shelf-archive-sheet")).getByRole("button", { name: "除名" }));
    fireEvent.click(within(screen.getByTestId("shelf-archive-sheet")).getByRole("button", { name: "外す" }));
    fireEvent.click(screen.getByTestId("shelf-archive-sheet-close"));
    await waitFor(() => expect(within(screen.getByTestId("shelf-archive-sheet")).queryByRole("heading")).toBeNull());
    fireEvent.click(screen.getByTestId("shelf-archive-next"));
    await waitFor(() => expect((screen.getByRole("slider")).getAttribute("aria-valuenow")).toBe("3"));
    fireEvent.click(screen.getByTestId("shelf-archive-open"));
    expect(within(screen.getByTestId("shelf-archive-sheet")).getByRole("heading", { name: "商店街のラムネ" })).toBeTruthy();

    // 失敗で返っても、エラーは無関係な本のシートに出さない。
    finishDelete(jsonResponse({ success: false, error: "除名に失敗しました" }, 500));
    await waitFor(() => expect(isDisabled(screen.getByTestId("shelf-archive-read"))).toBe(false));
    expect(within(screen.getByTestId("shelf-archive-sheet")).getByRole("heading", { name: "商店街のラムネ" })).toBeTruthy();
    expect(within(screen.getByTestId("shelf-archive-sheet")).queryByText("除名に失敗しました")).toBeNull();
  });

  it("does not close the open sheet when a removal of a different book succeeds", async () => {
    let finishDelete: (response: Response) => void = () => undefined;
    vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
      if (init?.method === "DELETE") {
        return new Promise<Response>((resolve) => {
          finishDelete = resolve;
        });
      }
      return Promise.resolve(jsonResponse(SHARE_RESPONSE));
    });
    renderShelf({ isOwner: true, shelfId: "shelf_1" });

    fireEvent.click(screen.getByTestId("shelf-archive-prev"));
    await waitFor(() => expect((screen.getByRole("slider")).getAttribute("aria-valuenow")).toBe("1"));
    fireEvent.click(screen.getByTestId("shelf-archive-open"));
    fireEvent.click(within(screen.getByTestId("shelf-archive-sheet")).getByRole("button", { name: "除名" }));
    fireEvent.click(within(screen.getByTestId("shelf-archive-sheet")).getByRole("button", { name: "外す" }));
    fireEvent.click(screen.getByTestId("shelf-archive-sheet-close"));
    await waitFor(() => expect(within(screen.getByTestId("shelf-archive-sheet")).queryByRole("heading")).toBeNull());

    fireEvent.click(screen.getByTestId("shelf-archive-next"));
    await waitFor(() => expect((screen.getByRole("slider")).getAttribute("aria-valuenow")).toBe("2"));
    fireEvent.click(screen.getByTestId("shelf-archive-open"));
    finishDelete(jsonResponse({ success: true }));

    // 外れたのは No.01。開いている「夕暮れの体育館」のシートはそのまま。
    await waitFor(() => expect((screen.getByRole("slider")).getAttribute("aria-valuemax")).toBe("2"));
    expect(within(screen.getByTestId("shelf-archive-sheet")).getByRole("heading", { name: "夕暮れの体育館" })).toBeTruthy();
  });

  it("keeps a plain list of links for screen readers", () => {
    renderShelf();
    const nav = screen.getByRole("navigation", { name: "この棚の絵本一覧" });
    expect((within(nav).getByRole("link", { name: /夕暮れの体育館/ })).getAttribute("href")).toBe("/share/share-new");
    expect(within(nav).getByText(/はじめての遠足.*公開リンクを準備中/)).toBeTruthy();
  });
});
