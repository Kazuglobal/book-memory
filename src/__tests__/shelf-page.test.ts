import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  shelfFindUnique: vi.fn(),
  notFound: vi.fn(),
  shelfBookGridProps: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    shelf: {
      findUnique: mocks.shelfFindUnique,
    },
  },
}));

vi.mock("next/navigation", () => ({
  notFound: mocks.notFound,
}));

vi.mock("@/components/ShelfBookGrid", () => ({
  default: (props: unknown) => {
    mocks.shelfBookGridProps(props);
    return React.createElement("div");
  },
}));

describe("/shelf/[shareUuid] page", () => {
  afterEach(() => {
    vi.clearAllMocks();
    vi.resetModules();
  });

  it("passes storage-resolved coverImagePath into ShelfBookGrid", async () => {
    mocks.shelfFindUnique.mockResolvedValue({
      id: "shelf_1",
      name: "同期会 2026",
      joinToken: "550e8400-e29b-41d4-a716-446655440000",
      shareUuid: "660e8400-e29b-41d4-a716-446655440000",
      books: [
        {
          book: {
            id: "book_1",
            title: "思い出の絵本",
            authorName: "山田太郎",
            isLatest: true,
            illustrationStyle: "storybook",
            status: "completed",
            createdAt: new Date("2026-04-22T00:00:00.000Z"),
            pages: [
              {
                imagePath: "/legacy/books/book_1/page-00.png",
                imageStorageKey: "books/book_1/pages/page_1.png",
              },
            ],
            shareLinks: [{ uuid: "share-uuid-1" }],
            _count: { likes: 4, comments: 2 },
          },
        },
      ],
    });

    const ShelfPage = (await import("@/app/shelf/[shareUuid]/page")).default;
    renderToStaticMarkup(
      await ShelfPage({
        params: Promise.resolve({ shareUuid: "660e8400-e29b-41d4-a716-446655440000" }),
      })
    );

    expect(mocks.shelfBookGridProps).toHaveBeenCalledWith(
      expect.objectContaining({
        books: [
          expect.objectContaining({
            coverImagePath: "/api/books/book_1/pages/page_1/image",
            likeCount: 4,
            commentCount: 2,
            publicShareUuid: "share-uuid-1",
          }),
        ],
        joinHref: "/join/550e8400-e29b-41d4-a716-446655440000?from=shelf",
        shareUuid: "660e8400-e29b-41d4-a716-446655440000",
      })
    );
  });

  it("renders shelf join CTAs and opts public shelves out of indexing", async () => {
    mocks.shelfFindUnique.mockResolvedValue({
      id: "shelf_1",
      name: "同期会 2026",
      joinToken: "550e8400-e29b-41d4-a716-446655440000",
      shareUuid: "660e8400-e29b-41d4-a716-446655440000",
      books: [],
    });

    const pageModule = await import("@/app/shelf/[shareUuid]/page");
    const markup = renderToStaticMarkup(
      await pageModule.default({
        params: Promise.resolve({ shareUuid: "660e8400-e29b-41d4-a716-446655440000" }),
      })
    );

    expect(markup).toContain(
      'href="/join/550e8400-e29b-41d4-a716-446655440000?from=shelf"'
    );
    expect(markup).toContain('data-engagement-event="shelf_join_cta_click"');
    expect(pageModule.metadata).toEqual({
      robots: {
        index: false,
        follow: false,
      },
    });
    expect(mocks.shelfBookGridProps).toHaveBeenCalledWith(
      expect.objectContaining({
        joinHref: "/join/550e8400-e29b-41d4-a716-446655440000?from=shelf",
        shareUuid: "660e8400-e29b-41d4-a716-446655440000",
      })
    );
  });
});
