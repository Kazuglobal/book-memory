import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  shelfFindUnique: vi.fn(),
  notFound: vi.fn(),
  shelfArchiveProps: vi.fn(),
  shelfGridProps: vi.fn(),
}));

vi.mock("next-intl/server", async () =>
  (await import("@/test-utils/intlServer")).nextIntlServerMock()
);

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

// 棚は曲面の本棚（絵本が1冊以上）かカード一覧（0冊）が描く。ここでは中身を
// 描かず、ページが渡すデータの契約だけを検証する。
vi.mock("@/components/shelfArchive/ShelfArchive", () => ({
  default: (props: unknown) => {
    mocks.shelfArchiveProps(props);
    return React.createElement("div", { "data-testid": "shelf-archive" });
  },
}));

vi.mock("@/components/ShelfBookGrid", () => ({
  default: (props: unknown) => {
    mocks.shelfGridProps(props);
    return React.createElement("div", { "data-testid": "shelf-grid" });
  },
}));

describe("/shelf/[shareUuid] page", () => {
  afterEach(() => {
    vi.clearAllMocks();
    vi.resetModules();
  });

  // 最初のケースだけページモジュールの初回 import 分を余分に食う。
  // フルスイートを並列で回すと既定の5秒に触れることがあるので広げる。
  it("falls back to the first page image when a book has no dedicated cover yet", { timeout: 30_000 }, async () => {
    mocks.shelfFindUnique.mockResolvedValue({
      id: "shelf_1",
      name: "同期会 2026",
      eventDate: null,
      description: null,
      joinToken: "550e8400-e29b-41d4-a716-446655440000",
      shareUuid: "660e8400-e29b-41d4-a716-446655440000",
      interviews: [],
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
                id: "page_1",
                imagePath: "/legacy/books/book_1/page-00.png",
                imageStorageKey: "books/book_1/pages/page_1.png",
                imageStatus: "completed",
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

    expect(mocks.shelfGridProps).not.toHaveBeenCalled();
    expect(mocks.shelfArchiveProps).toHaveBeenCalledWith(
      expect.objectContaining({
        books: [
          expect.objectContaining({
            coverImagePath: "/api/books/book_1/cover",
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

  it("prefers the dedicated cover route once the book has one", async () => {
    mocks.shelfFindUnique.mockResolvedValue({
      id: "shelf_1",
      name: "同期会 2026",
      eventDate: null,
      description: null,
      joinToken: "550e8400-e29b-41d4-a716-446655440000",
      shareUuid: "660e8400-e29b-41d4-a716-446655440000",
      interviews: [],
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
            coverStorageKey: "books/book_1/cover.png",
            pages: [
              {
                id: "page_1",
                imagePath: "/legacy/books/book_1/page-00.png",
                imageStorageKey: "books/book_1/pages/page_1.png",
                imageStatus: "completed",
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

    expect(mocks.shelfArchiveProps).toHaveBeenCalledWith(
      expect.objectContaining({
        books: [expect.objectContaining({ coverImagePath: "/api/books/book_1/cover" })],
      })
    );
  });

  // Next passes a repeated query key as an array: /shelf/<uuid>?group=a&group=b.
  it("survives ?group= given twice and opens the first class", async () => {
    mocks.shelfFindUnique.mockResolvedValue({
      id: "shelf_1",
      name: "同期会 2026",
      eventDate: null,
      description: null,
      groupsJson: JSON.stringify(["3年A組", "3年B組"]),
      joinToken: "550e8400-e29b-41d4-a716-446655440000",
      shareUuid: "660e8400-e29b-41d4-a716-446655440000",
      interviews: [],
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
            coverStorageKey: "books/book_1/cover.png",
            interview: { groupName: "3年B組" },
            pages: [],
            shareLinks: [{ uuid: "share-uuid-1" }],
            _count: { likes: 0, comments: 0 },
          },
        },
      ],
    });

    const ShelfPage = (await import("@/app/shelf/[shareUuid]/page")).default;
    renderToStaticMarkup(
      await ShelfPage({
        params: Promise.resolve({ shareUuid: "660e8400-e29b-41d4-a716-446655440000" }),
        searchParams: Promise.resolve({ group: ["3年B組", "3年A組"] }),
      })
    );

    expect(mocks.shelfArchiveProps).toHaveBeenCalledWith(
      expect.objectContaining({ groups: ["3年A組", "3年B組"], initialGroup: "3年B組" })
    );
  });

  it("renders shelf join CTAs and opts public shelves out of indexing", async () => {
    mocks.shelfFindUnique.mockResolvedValue({
      id: "shelf_1",
      name: "同期会 2026",
      eventDate: null,
      description: null,
      joinToken: "550e8400-e29b-41d4-a716-446655440000",
      shareUuid: "660e8400-e29b-41d4-a716-446655440000",
      interviews: [],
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
    // まだ1冊も無い棚は、空の曲面の棚ではなくカード一覧（「まだありません」）を出す。
    expect(mocks.shelfArchiveProps).not.toHaveBeenCalled();
    expect(mocks.shelfGridProps).toHaveBeenCalledWith(
      expect.objectContaining({
        joinHref: "/join/550e8400-e29b-41d4-a716-446655440000?from=shelf",
        shareUuid: "660e8400-e29b-41d4-a716-446655440000",
      })
    );
    // 本棚のヒーローが無いときは、案内カードの棚の名前がページの h1。
    expect(markup).toMatch(/<h1[^>]*>同期会 2026<\/h1>/);
  });

  it("renders reunion context (countdown, organizer message, progress, in-progress authors)", async () => {
    const { getEventCountdown } = await import("@/lib/shelfView");
    const eventDate = new Date(Date.now() + 10 * 86_400_000);
    const countdown = getEventCountdown(eventDate, new Date());

    mocks.shelfFindUnique.mockResolvedValue({
      id: "shelf_1",
      name: "同期会 2026",
      eventDate,
      description: "当日までにみんなの絵本を読んでおいてね",
      joinToken: "550e8400-e29b-41d4-a716-446655440000",
      shareUuid: "660e8400-e29b-41d4-a716-446655440000",
      interviews: [
        {
          authorName: "山田太郎",
          status: "completed",
          books: [{ id: "book_1", status: "completed" }],
          turns: [],
        },
        {
          authorName: "佐藤花子",
          status: "completed",
          books: [{ id: "book_2", status: "generating" }],
          turns: [],
        },
        { authorName: "鈴木一郎", status: "active", books: [], turns: [] },
      ],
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
            pages: [],
            shareLinks: [{ uuid: "share-uuid-1" }],
            _count: { likes: 0, comments: 0 },
          },
        },
      ],
    });

    const ShelfPage = (await import("@/app/shelf/[shareUuid]/page")).default;
    const markup = renderToStaticMarkup(
      await ShelfPage({
        params: Promise.resolve({ shareUuid: "660e8400-e29b-41d4-a716-446655440000" }),
      })
    );

    if (countdown.kind === "upcoming") {
      expect(markup).toContain(`あと${countdown.daysLeft}日`);
    }
    expect(markup).toContain("当日までにみんなの絵本を読んでおいてね");
    expect(markup).toContain("3人が参加");
    expect(markup).toContain("1冊完成");
    expect(mocks.shelfArchiveProps).toHaveBeenCalledWith(
      expect.objectContaining({
        inProgressCount: 2,
      })
    );
    expect(markup).toContain("佐藤花子さんが作成中です / 鈴木一郎さんが作成中です");
    // 曲面の本棚が h1 を持つので、案内カードの見出しは h2 に下がる。
    expect(markup).toMatch(/<h2[^>]*>同期会 2026<\/h2>/);
    expect(markup).not.toMatch(/<h1[^>]*>同期会 2026<\/h1>/);
  });

  it("counts separate interviews even when participants use the same display name", async () => {
    mocks.shelfFindUnique.mockResolvedValue({
      id: "shelf_1",
      name: "同期会 2026",
      eventDate: null,
      description: null,
      joinToken: "550e8400-e29b-41d4-a716-446655440000",
      shareUuid: "660e8400-e29b-41d4-a716-446655440000",
      interviews: [
        {
          authorName: "同じ名前",
          status: "completed",
          books: [{ id: "book_1", status: "completed" }],
          turns: [],
        },
        {
          authorName: "同じ名前",
          status: "completed",
          books: [{ id: "book_2", status: "completed" }],
          turns: [],
        },
      ],
      books: [
        {
          book: {
            id: "book_1",
            title: "一冊目",
            authorName: "同じ名前",
            isLatest: true,
            illustrationStyle: "storybook",
            status: "completed",
            createdAt: new Date("2026-04-22T00:00:00.000Z"),
            pages: [],
            shareLinks: [{ uuid: "share-uuid-1" }],
            _count: { likes: 0, comments: 0 },
          },
        },
        {
          book: {
            id: "book_2",
            title: "二冊目",
            authorName: "同じ名前",
            isLatest: true,
            illustrationStyle: "storybook",
            status: "completed",
            createdAt: new Date("2026-04-23T00:00:00.000Z"),
            pages: [],
            shareLinks: [{ uuid: "share-uuid-2" }],
            _count: { likes: 0, comments: 0 },
          },
        },
      ],
    });

    const ShelfPage = (await import("@/app/shelf/[shareUuid]/page")).default;
    const markup = renderToStaticMarkup(
      await ShelfPage({
        params: Promise.resolve({
          shareUuid: "660e8400-e29b-41d4-a716-446655440000",
        }),
      })
    );

    expect(markup).toContain("2人が参加");
    expect(markup).toContain("2冊完成");
  });
});
