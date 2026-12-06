// @vitest-environment happy-dom
// Shared reader smoke test: the book and reactions render together in both locales.

import React from "react";
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderWithIntl } from "@/test-utils/intl";

const routerPush = vi.fn();

vi.mock("next/navigation", () => ({
  useParams: () => ({ uuid: "test-uuid" }),
  useRouter: () => ({ push: routerPush }),
}));

const viewerProps = vi.hoisted(() => ({ last: null as null | { pages: unknown[] } }));

vi.mock("@/components/BookViewer", () => ({
  default: (props: { pages: unknown[] }) => {
    viewerProps.last = props;
    return <div data-testid="book-viewer" />;
  },
}));

vi.mock("@/components/ShareEngagementPanel", () => ({
  default: () => <div data-testid="engagement-panel" />,
}));

vi.mock("@/lib/readBooks", () => ({
  markBookAsRead: vi.fn(),
}));

import ShareBookView from "@/components/ShareBookView";

function stubShareFetch(
  shelf: { shareUuid: string; name: string } | null = null,
  pages: unknown[] = []
) {
  const fetchMock = vi.fn(async () => ({
    json: async () => ({
      success: true,
      data: {
        book: {
          id: "book_1",
          title: "なつのぼうけん",
          authorName: "花子",
          pages,
        },
        navigation: {
          previous: null,
          next: { uuid: "uuid-next", title: "ふゆのおはなし" },
          position: { current: 1, total: 3 },
        },
        shelf,
      },
    }),
  }));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

describe("ShareBookView i18n", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it("renders the Japanese reader, reactions, and shelf navigation", async () => {
    stubShareFetch();
    renderWithIntl(<ShareBookView />);

    expect(
      await screen.findByText("花子さんのおもいでが、一冊の絵本になりました")
    ).toBeTruthy();
    expect(screen.getByText("本棚の1冊目 / 全3冊")).toBeTruthy();
    expect(screen.getByText("上スワイプで次へ")).toBeTruthy();
    expect(screen.getByText("次の絵本: ふゆのおはなし")).toBeTruthy();
    expect(screen.getByTestId("book-viewer").parentElement?.className).toBe("share-reader-book");
    expect(screen.getByTestId("engagement-panel")).toBeTruthy();
  });

  it("renders English copy in the en locale", async () => {
    stubShareFetch();
    renderWithIntl(<ShareBookView />, { locale: "en" });

    expect(
      await screen.findByText("花子's memories became a picture book")
    ).toBeTruthy();
    expect(screen.getByText("Book 1 of 3 on this shelf")).toBeTruthy();
    expect(screen.getByText("Next book: ふゆのおはなし")).toBeTruthy();
    expect(screen.getByTestId("book-viewer")).toBeTruthy();
    expect(screen.getByTestId("engagement-panel")).toBeTruthy();
  });

  // 写真かどうかは読む部品まで渡す（API の値をそのまま。絵の見せ方は写真も生成した絵も同じ）。
  it("tells the reader which page pictures are the owner's photos", async () => {
    stubShareFetch(null, [
      { id: "p0", pageIndex: 0, text: "a", imagePath: "/x/0", imageStatus: "completed", imageUploaded: true },
      { id: "p1", pageIndex: 1, text: "b", imagePath: "/x/1", imageStatus: "completed", imageUploaded: false },
    ]);
    renderWithIntl(<ShareBookView />);
    await screen.findByTestId("book-viewer");

    const pages = viewerProps.last!.pages as Array<{ imageUploaded?: boolean }>;
    expect(pages.map((page) => page.imageUploaded)).toEqual([true, false]);
  });

  it("links back to the shelf the book is displayed on (F-4+)", async () => {
    stubShareFetch({ shareUuid: "660e8400-e29b-41d4-a716-446655440000", name: "3年B組" });
    renderWithIntl(<ShareBookView />);

    const link = await screen.findByText("『3年B組』の本棚でみんなの本を見る →");
    expect(link.getAttribute("href")).toBe("/shelf/660e8400-e29b-41d4-a716-446655440000");
  });

  it("shows no shelf link for a book that is not on a shelf", async () => {
    stubShareFetch(null);
    renderWithIntl(<ShareBookView />);

    await screen.findByText("花子さんのおもいでが、一冊の絵本になりました");
    expect(screen.queryByText(/の本棚でみんなの本を見る/)).toBeNull();
    expect(screen.queryByRole("link", { name: /本棚へもどる/ })).toBeNull();
  });
});

// 2026-12-05 の報告: 本棚から本を開いて「いいね・かんそう」で共有ページへ来ると、本棚へ
// 戻るボタンが無かった。API は棚を持ち主と幹事にしか教えない（棚 URL は参加リンクを
// 載せる。AR-001）ので、本棚のページから来た人にだけ、来た棚へ戻るリンクを出す。
describe("ShareBookView way back to the shelf the visitor came from", () => {
  const SHELF_UUID = "660e8400-e29b-41d4-a716-446655440000";

  function stubReferrer(referrer: string) {
    vi.spyOn(document, "referrer", "get").mockReturnValue(referrer);
  }

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    vi.clearAllMocks();
  });

  it("links back to the shelf page the visitor opened the book from", async () => {
    stubReferrer(`${window.location.origin}/shelf/${SHELF_UUID}`);
    stubShareFetch(null);
    renderWithIntl(<ShareBookView />);

    const link = await screen.findByRole("link", { name: "本棚へもどる" });
    expect(link.getAttribute("href")).toBe(`/shelf/${SHELF_UUID}`);
    // The title (the author's name) stays next to the short link.
    expect(screen.getByText("花子さんのおもいでが、一冊の絵本になりました")).toBeTruthy();
  });

  it("says it in English in the en locale", async () => {
    stubReferrer(`${window.location.origin}/shelf/${SHELF_UUID}`);
    stubShareFetch(null);
    renderWithIntl(<ShareBookView />, { locale: "en" });

    const link = await screen.findByRole("link", { name: "Back to the shelf" });
    expect(link.getAttribute("href")).toBe(`/shelf/${SHELF_UUID}`);
  });

  it("shows only the named link when the API names the shelf (owner / organizer)", async () => {
    stubReferrer(`${window.location.origin}/shelf/${SHELF_UUID}`);
    stubShareFetch({ shareUuid: SHELF_UUID, name: "3年B組" });
    renderWithIntl(<ShareBookView />);

    await screen.findByText("『3年B組』の本棚でみんなの本を見る →");
    expect(screen.queryByRole("link", { name: "本棚へもどる" })).toBeNull();
  });

  it.each([
    ["another site's shelf path", `https://example.com/shelf/${SHELF_UUID}`],
    ["the new-shelf page", `${window.location.origin}/shelf/new`],
    ["a page that is not a shelf", `${window.location.origin}/library`],
    ["no referrer", ""],
  ])("shows no way back from %s", async (_label, referrer) => {
    stubReferrer(referrer);
    stubShareFetch(null);
    renderWithIntl(<ShareBookView />);

    await screen.findByText("花子さんのおもいでが、一冊の絵本になりました");
    expect(screen.queryByRole("link", { name: "本棚へもどる" })).toBeNull();
  });

  it("offers the way back when the book cannot be shown either", async () => {
    stubReferrer(`${window.location.origin}/shelf/${SHELF_UUID}`);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ json: async () => ({ success: false, error: "この絵本は非公開です" }) }))
    );
    renderWithIntl(<ShareBookView />);

    await screen.findByText("この絵本は非公開です");
    expect(screen.getByRole("link", { name: "本棚へもどる" }).getAttribute("href")).toBe(
      `/shelf/${SHELF_UUID}`
    );
  });
});

// A vertical swipe flips to the next book only where the page cannot scroll
// (the desktop reader is locked to one screen). On a phone the page scrolls,
// and the same swipe is how you read down the page.
describe("ShareBookView swipe between books", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    vi.clearAllMocks();
  });

  function stubPageHeight(scrollHeight: number, clientHeight: number) {
    const root = document.scrollingElement ?? document.documentElement;
    vi.spyOn(root, "scrollHeight", "get").mockReturnValue(scrollHeight);
    vi.spyOn(root, "clientHeight", "get").mockReturnValue(clientHeight);
  }

  async function swipeUp() {
    const shell = (await screen.findByTestId("book-viewer")).closest(
      ".share-reader-shell"
    ) as HTMLElement;
    fireEvent.touchStart(shell, { touches: [{ clientX: 100, clientY: 400 }] });
    fireEvent.touchEnd(shell, { changedTouches: [{ clientX: 100, clientY: 200 }] });
  }

  it("flips to the next book when the page does not scroll", async () => {
    stubShareFetch();
    renderWithIntl(<ShareBookView />);
    stubPageHeight(600, 600);

    await swipeUp();

    expect(routerPush).toHaveBeenCalledWith("/share/uuid-next");
  });

  it("leaves the swipe to scrolling when the page scrolls", async () => {
    stubShareFetch();
    renderWithIntl(<ShareBookView />);
    stubPageHeight(1400, 600);

    await swipeUp();

    expect(routerPush).not.toHaveBeenCalled();
  });

  // The arrow and page keys follow the same rule: on a page that scrolls they
  // scroll it, like Space and End do.
  it("flips to the next book with ArrowDown when the page does not scroll", async () => {
    stubShareFetch();
    renderWithIntl(<ShareBookView />);
    await screen.findByTestId("book-viewer");
    stubPageHeight(600, 600);

    fireEvent.keyDown(document.body, { key: "ArrowDown" });

    expect(routerPush).toHaveBeenCalledWith("/share/uuid-next");
  });

  it("leaves ArrowDown and PageDown to scrolling when the page scrolls", async () => {
    stubShareFetch();
    renderWithIntl(<ShareBookView />);
    await screen.findByTestId("book-viewer");
    stubPageHeight(1400, 600);

    fireEvent.keyDown(document.body, { key: "ArrowDown" });
    fireEvent.keyDown(document.body, { key: "PageDown" });

    expect(routerPush).not.toHaveBeenCalled();
  });
});
