import { afterEach, describe, expect, it, vi } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { ComponentProps } from "react";
import type ShelfBookGridComponent from "@/components/ShelfBookGrid";

type ShelfBookGridProps = ComponentProps<typeof ShelfBookGridComponent>;

async function renderGrid(props: ShelfBookGridProps): Promise<string> {
  const ShelfBookGrid = (await import("@/components/ShelfBookGrid")).default;
  return renderToStaticMarkup(React.createElement(ShelfBookGrid, props));
}

function makeBook(overrides: Partial<ShelfBookGridProps["books"][number]>) {
  return {
    id: "book_1",
    title: "思い出の絵本",
    authorName: "山田太郎",
    isLatest: true,
    illustrationStyle: "storybook",
    status: "completed" as const,
    createdAt: "2026-04-10T00:00:00.000Z",
    coverImagePath: null,
    likeCount: 12,
    commentCount: 3,
    publicShareUuid: "share-uuid-1",
    ...overrides,
  };
}

describe("ShelfBookGrid", () => {
  afterEach(() => {
    vi.resetModules();
  });

  it("links cards to public share URLs instead of direct book URLs", async () => {
    const markup = await renderGrid({
      shelfName: "同期会 2026",
      books: [makeBook({})],
    });

    expect(markup).toContain('href="/share/share-uuid-1"');
    expect(markup).not.toContain('href="/book/book_1"');
    expect(markup).toContain(">12</span>");
    expect(markup).toContain(">3</span>");
  });

  it("does not fall back to direct book URLs when no public share exists", async () => {
    const markup = await renderGrid({
      shelfName: "同期会 2026",
      books: [makeBook({ likeCount: 0, commentCount: 0, publicShareUuid: null })],
    });

    expect(markup).not.toContain('href="/book/book_1"');
    expect(markup).toContain("公開リンクを準備中");
  });

  it("shows a join CTA in the empty shelf state when joinHref is provided", async () => {
    const markup = await renderGrid({
      shelfName: "同期会 2026",
      books: [],
      joinHref: "/join/550e8400-e29b-41d4-a716-446655440000?from=shelf",
      shareUuid: "660e8400-e29b-41d4-a716-446655440000",
    });

    expect(markup).toContain("まだ絵本がありません");
    expect(markup).toContain(
      'href="/join/550e8400-e29b-41d4-a716-446655440000?from=shelf"'
    );
    expect(markup).toContain('data-engagement-location="shelf_empty"');
  });

  it("renders books in a wrapping grid sorted by newest first", async () => {
    const markup = await renderGrid({
      shelfName: "同期会 2026",
      books: [
        makeBook({
          id: "book_old",
          title: "古い絵本",
          createdAt: "2026-04-01T00:00:00.000Z",
          publicShareUuid: "share-old",
        }),
        makeBook({
          id: "book_new",
          title: "新しい絵本",
          createdAt: "2026-04-20T00:00:00.000Z",
          publicShareUuid: "share-new",
        }),
      ],
    });

    expect(markup).toContain("grid-cols-2");
    expect(markup.indexOf("share-new")).toBeLessThan(markup.indexOf("share-old"));
    expect(markup).toContain("新着順");
    expect(markup).toContain("名前順");
  });

  it("renders in-progress placeholder cards for joined participants", async () => {
    const markup = await renderGrid({
      shelfName: "同期会 2026",
      books: [makeBook({})],
      inProgressAuthors: ["佐藤花子", "鈴木一郎"],
    });

    expect(markup).toContain("佐藤花子");
    expect(markup).toContain("さんが作成中です");
    expect(markup).toContain("鈴木一郎");
  });

  it("does not show remove button when isOwner is false", async () => {
    const markup = await renderGrid({
      shelfName: "同期会 2026",
      books: [makeBook({})],
      isOwner: false,
      shelfId: "clxshelfidvalidabcde1234",
    });

    expect(markup).not.toContain("除名");
  });

  it("shows remove button when isOwner is true and shelfId is provided", async () => {
    const markup = await renderGrid({
      shelfName: "同期会 2026",
      books: [makeBook({})],
      isOwner: true,
      shelfId: "clxshelfidvalidabcde1234",
    });

    expect(markup).toContain("除名");
  });
});
