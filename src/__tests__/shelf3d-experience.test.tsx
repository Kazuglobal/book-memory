// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithIntl } from "@/test-utils/intl";
import Shelf3DExperience, {
  type Shelf3DCard,
} from "@/components/shelf3d/Shelf3DExperience";

// WebGL の Canvas は happy-dom では動かないので、シーンは差し替える。
// ここで検証したいのは「3Dが使えるとき・使えないときに DOM 側が何を出すか」。
vi.mock("@/components/shelf3d/ShelfCanvas", () => ({
  default: () => null,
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
});
