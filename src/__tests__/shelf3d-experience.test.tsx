// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { renderWithIntl } from "@/test-utils/intl";
import Shelf3DExperience, {
  type Shelf3DCard,
} from "@/components/shelf3d/Shelf3DExperience";

let capturedOnContextLost: (() => void) | undefined;

// WebGL の Canvas は happy-dom では動かないので、シーンは差し替える。
// ここで検証したいのは「3Dが使えるとき・使えないときに DOM 側が何を出すか」。
vi.mock("@/components/shelf3d/ShelfCanvas", () => ({
  default: ({ onContextLost }: { onContextLost?: () => void }) => {
    capturedOnContextLost = onContextLost;
    return null;
  },
}));

const BOOKS: Shelf3DCard[] = [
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
    title: "walking home",
    authorName: "鈴木一郎",
    isLatest: true,
    illustrationStyle: "watercolor",
    status: "completed",
    createdAt: "2026-04-01T00:00:00.000Z",
    coverImagePath: null,
    likeCount: 1,
    commentCount: 0,
    publicShareUuid: null,
  },
];

function enableWebgl(enabled: boolean) {
  const context = {
    getExtension: () => ({ loseContext: () => undefined }),
  };
  HTMLCanvasElement.prototype.getContext = vi.fn(() =>
    enabled ? (context as unknown as RenderingContext) : null
  ) as unknown as HTMLCanvasElement["getContext"];
}

describe("Shelf3DExperience", () => {
  beforeEach(() => {
    capturedOnContextLost = undefined;
    window.localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("shows the 3D stage and the presented book when WebGL is available", async () => {
    enableWebgl(true);

    renderWithIntl(
      <Shelf3DExperience shelfName="3年A組" books={BOOKS} shareUuid="shelf-uuid" />
    );

    expect(await screen.findByTestId("shelf3d-stage")).toBeTruthy();
    // 新着順の先頭が表に出ている本になる。
    expect(screen.getAllByText("夕暮れの体育館").length).toBeGreaterThan(0);
    expect(screen.getByTestId("shelf3d-read")).toBeTruthy();
  });

  it("shows every cover on the shelf and selects a book directly", async () => {
    enableWebgl(true);

    renderWithIntl(<Shelf3DExperience shelfName="3年A組" books={BOOKS} />);

    const rail = await screen.findByTestId("shelf3d-book-rail");
    expect(rail.textContent).toContain("全2冊");
    expect(screen.getByTestId("shelf3d-rail-book-0")).toBeTruthy();
    const secondBook = screen.getByTestId("shelf3d-rail-book-1");
    fireEvent.click(secondBook);
    expect(secondBook.getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("heading", { name: "walking home" })).toBeTruthy();
  });

  it("keeps every book reachable as a plain link for assistive tech", async () => {
    enableWebgl(true);

    renderWithIntl(
      <Shelf3DExperience shelfName="3年A組" books={BOOKS} shareUuid="shelf-uuid" />
    );

    await screen.findByTestId("shelf3d-stage");
    const link = screen.getByRole("link", { name: /夕暮れの体育館/ });
    expect(link.getAttribute("href")).toBe("/share/share-new");
    // 公開リンクがまだ無い本はリンクにしない（404 に飛ばさない）。
    expect(screen.queryByRole("link", { name: /walking home/ })).toBeNull();
  });

  it("falls back to the card list when WebGL is unavailable", async () => {
    enableWebgl(false);

    renderWithIntl(
      <Shelf3DExperience shelfName="3年A組" books={BOOKS} shareUuid="shelf-uuid" />
    );

    expect(
      await screen.findByText(
        "お使いの環境では3D表示が使えないため、一覧で表示しています。"
      )
    ).toBeTruthy();
    expect(screen.queryByTestId("shelf3d-stage")).toBeNull();
    expect(screen.getAllByRole("link").some((node) => node.getAttribute("href") === "/share/share-new")).toBe(true);
  });

  it("offers the owner a way to take a book off the shelf", async () => {
    enableWebgl(true);

    renderWithIntl(
      <Shelf3DExperience
        shelfName="3年A組"
        books={BOOKS}
        shareUuid="shelf-uuid"
        isOwner
        shelfId="shelf_1"
      />
    );

    await screen.findByTestId("shelf3d-stage");
    expect(screen.getByTestId("remove-book-book_new")).toBeTruthy();
  });

  it("does not steal focus when the page loads", async () => {
    enableWebgl(true);

    renderWithIntl(
      <Shelf3DExperience shelfName="3年A組" books={BOOKS} shareUuid="shelf-uuid" />
    );

    const stage = await screen.findByTestId("shelf3d-stage");
    // ここでフォーカスを奪うと、以後 Space がページスクロールではなく
    // 「絵本を開く」に化けて、キーボードで読み進められなくなる。
    expect(document.activeElement).not.toBe(stage);
  });

  it("still shows who is currently making a book when no book is finished yet", async () => {
    enableWebgl(true);

    renderWithIntl(
      <Shelf3DExperience
        shelfName="3年A組"
        books={[]}
        shareUuid="shelf-uuid"
        joinHref="/join/token?from=shelf"
        inProgressAuthors={["田中さくら"]}
      />
    );

    // 空の3Dの棚板を見せても意味がないので、カード一覧側に任せる。
    expect(await screen.findByText("田中さくらさんが作成中です")).toBeTruthy();
    expect(screen.queryByTestId("shelf3d-stage")).toBeNull();
  });

  // --- characterization (LP 3D queue 2026-09-28, #1) -----------------------
  // /shelf の既定の動作を固定する。デモ用の差し込み口（loadPages / demo /
  // autoAdvanceMs）を足しても、props を渡さない限りここは変わってはいけない。
  describe("default /shelf behavior (characterization)", () => {
    function stubShareFetch() {
      const fetchMock = vi.fn(async () => ({
        json: async () => ({
          success: true,
          data: {
            book: {
              pages: [
                { pageIndex: 0, text: "一ページ目", imagePath: "/p0.png" },
                { pageIndex: 1, text: "二ページ目", imagePath: "/p1.png" },
              ],
            },
          },
        }),
      }));
      vi.stubGlobal("fetch", fetchMock);
      return fetchMock;
    }

    afterEach(() => {
      vi.unstubAllGlobals();
    });

    it("reads a shared book through /api/share and records it as read", async () => {
      enableWebgl(true);
      const fetchMock = stubShareFetch();

      renderWithIntl(
        <Shelf3DExperience shelfName="3年A組" books={BOOKS} shareUuid="shelf-uuid" />
      );

      fireEvent.click(await screen.findByTestId("shelf3d-read"));

      await waitFor(() => expect(screen.getByTestId("shelf3d-spread")).toBeTruthy());
      expect(fetchMock).toHaveBeenCalledWith("/api/share/share-new");
      // 読書中も共有ページ（いいね・かんそう）への導線を残す。
      expect(
        screen.getAllByRole("link", { name: /いいね・かんそう/ })[0].getAttribute("href")
      ).toBe("/share/share-new");
      expect(JSON.parse(window.localStorage.getItem("ehon_read_books") ?? "[]")).toContain(
        "book_new"
      );
    });

    it("does not fetch a book whose share link is not ready yet", async () => {
      enableWebgl(true);
      const fetchMock = stubShareFetch();

      renderWithIntl(
        <Shelf3DExperience shelfName="3年A組" books={BOOKS} shareUuid="shelf-uuid" />
      );

      fireEvent.click(await screen.findByRole("button", { name: "つぎの絵本" }));
      fireEvent.click(screen.getByTestId("shelf3d-read"));

      expect(await screen.findByRole("alert")).toBeTruthy();
      expect(screen.getByRole("alert").textContent).toContain("公開リンクを準備中");
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it("shows likes, comments, sorting and the unread notice in the HUD", async () => {
      enableWebgl(true);

      renderWithIntl(
        <Shelf3DExperience shelfName="3年A組" books={BOOKS} shareUuid="shelf-uuid" />
      );

      await screen.findByTestId("shelf3d-stage");
      expect(screen.getByRole("group", { name: "絵本の並び替え" })).toBeTruthy();
      expect(await screen.findByText("まだ読んでいない絵本が2冊あります")).toBeTruthy();
      expect(screen.getByText("7")).toBeTruthy();
      expect(screen.getByText("3")).toBeTruthy();
      expect(
        screen.getAllByRole("link", { name: /いいね・かんそう/ })[0].getAttribute("href")
      ).toBe("/share/share-new");
    });
  });

  // 狭い画面では 3D の見開きが 1 ページ約 150px になり、本文が数 px に縮む。
  // 「よむ」は DOM のリーダーをその場で開く。
  describe("on a narrow screen", () => {
    function stubNarrowScreen() {
      vi.stubGlobal(
        "matchMedia",
        vi.fn((query: string) => ({
          matches: query.includes("max-width"),
          media: query,
          addEventListener: () => undefined,
          removeEventListener: () => undefined,
        }))
      );
    }

    function stubShareFetch() {
      vi.stubGlobal(
        "fetch",
        vi.fn(async () => ({
          json: async () => ({
            success: true,
            data: {
              book: {
                pages: [
                  { id: "p0", pageIndex: 0, text: "一ページ目", imagePath: "/p0.png", imageStatus: "completed" },
                  { id: "p1", pageIndex: 1, text: "二ページ目", imagePath: "/p1.png", imageStatus: "completed" },
                ],
              },
            },
          }),
        }))
      );
    }

    afterEach(() => {
      vi.unstubAllGlobals();
    });

    it("opens the book in the DOM reader instead of the 3D spread", async () => {
      enableWebgl(true);
      stubNarrowScreen();
      stubShareFetch();

      renderWithIntl(
        <Shelf3DExperience shelfName="3年A組" books={BOOKS} shareUuid="shelf-uuid" />
      );

      fireEvent.click(await screen.findByTestId("shelf3d-read"));

      const reader = await screen.findByTestId("shelf-inline-reader");
      expect(reader.textContent).toContain("夕暮れの体育館");
      // 3D の読書用 HUD（見開きの番号）は出さない。
      expect(screen.queryByTestId("shelf3d-spread")).toBeNull();
      expect(
        screen.getByRole("link", { name: /いいね・かんそう/ }).getAttribute("href")
      ).toBe("/share/share-new");
      expect(JSON.parse(window.localStorage.getItem("ehon_read_books") ?? "[]")).toContain(
        "book_new"
      );
    });

    it("goes back to the shelf list from the reader", async () => {
      enableWebgl(true);
      stubNarrowScreen();
      stubShareFetch();

      renderWithIntl(
        <Shelf3DExperience shelfName="3年A組" books={BOOKS} shareUuid="shelf-uuid" />
      );

      fireEvent.click(await screen.findByTestId("shelf3d-read"));
      fireEvent.click(await screen.findByTestId("shelf-inline-reader-close"));

      await waitFor(() => expect(screen.queryByTestId("shelf-inline-reader")).toBeNull());
      expect(screen.getByTestId("shelf3d-book-rail")).toBeTruthy();
      expect(document.activeElement).toBe(screen.getByTestId("shelf3d-read"));
    });
  });

  it("invites the organizer to share the link when the shelf is empty", async () => {
    enableWebgl(true);

    renderWithIntl(
      <Shelf3DExperience
        shelfName="3年A組"
        books={[]}
        shareUuid="shelf-uuid"
        joinHref="/join/token?from=shelf"
      />
    );

    expect(await screen.findByText("まだ絵本がありません")).toBeTruthy();
    expect(screen.queryByTestId("shelf3d-stage")).toBeNull();
  });

  it("falls back to the card list and unsupported notice when WebGL context is lost in shelf mode", async () => {
    enableWebgl(true);

    renderWithIntl(
      <Shelf3DExperience shelfName="3年A組" books={BOOKS} shareUuid="shelf-uuid" />
    );

    expect(await screen.findByTestId("shelf3d-stage")).toBeTruthy();
    await waitFor(() => expect(capturedOnContextLost).toBeTypeOf("function"));

    act(() => {
      capturedOnContextLost?.();
    });

    await waitFor(() => expect(screen.queryByTestId("shelf3d-stage")).toBeNull());
    expect(
      screen
        .getByText("お使いの環境では3D表示が使えないため、一覧で表示しています。")
        .getAttribute("role")
    ).toBe("status");
    expect(screen.getAllByText("夕暮れの体育館").length).toBeGreaterThan(0);
  });

  it("notifies onContextLost and shows the demo fallback when WebGL context is lost in demo mode", async () => {
    enableWebgl(true);
    const onContextLost = vi.fn();

    renderWithIntl(
      <Shelf3DExperience
        shelfName="見本"
        books={BOOKS}
        demo
        fallback={<div data-testid="demo-css-fallback">CSS shelf</div>}
        onContextLost={onContextLost}
      />
    );

    expect(await screen.findByTestId("shelf3d-stage")).toBeTruthy();
    await waitFor(() => expect(capturedOnContextLost).toBeTypeOf("function"));

    act(() => {
      capturedOnContextLost?.();
    });

    expect(onContextLost).toHaveBeenCalledTimes(1);
    expect(await screen.findByTestId("demo-css-fallback")).toBeTruthy();
    expect(screen.queryByTestId("shelf3d-stage")).toBeNull();
  });
});
