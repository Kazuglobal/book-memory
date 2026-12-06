import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  bookFindMany: vi.fn(),
  getOwnedBookIdsFromCookies: vi.fn(),
  getShelfRows: vi.fn(),
}));

vi.mock("next-intl/server", async () =>
  (await import("@/test-utils/intlServer")).nextIntlServerMock()
);

vi.mock("@/lib/prisma", () => ({
  prisma: {
    book: {
      findMany: mocks.bookFindMany,
    },
  },
}));

vi.mock("@/lib/bookOwnership", () => ({
  getOwnedBookIdsFromCookies: mocks.getOwnedBookIdsFromCookies,
}));

vi.mock("@/components/BookCard", () => ({
  default: () => null,
}));

vi.mock("@/components/Icons", () => ({
  BookStackIcon: () => null,
}));

vi.mock("@/lib/bookLayout", () => ({
  getShelfRows: mocks.getShelfRows,
}));

describe("library page", () => {
  afterEach(() => {
    vi.clearAllMocks();
    vi.resetModules();
  });

  // UX-05: a failed first book stays listed so its owner can reach the
  // failure screen and make it again. A failed regeneration is never isLatest,
  // so the original book stays the one on the shelf.
  it("lists the latest books including failed ones", async () => {
    mocks.getOwnedBookIdsFromCookies.mockResolvedValue(["clxownedbookabcdefghijk1"]);
    mocks.bookFindMany.mockResolvedValue([]);

    const LibraryPage = (await import("@/app/library/page")).default;
    await LibraryPage({ searchParams: Promise.resolve({}) });

    expect(mocks.bookFindMany).toHaveBeenCalledWith({
      where: {
        id: { in: ["clxownedbookabcdefghijk1"] },
        isLatest: true,
        status: { in: ["completed", "partial", "generating", "failed"] },
      },
      orderBy: { createdAt: "desc" },
      include: {
        pages: {
          where: { imageStatus: "completed", imageStorageKey: { not: null } },
          orderBy: { pageIndex: "asc" },
          select: { id: true, imageStorageKey: true, imageStatus: true },
        },
        interview: {
          select: { shelf: { select: { shareUuid: true, name: true } } },
        },
      },
    });
  });

  it("skips the shelf query when the browser owns no books", async () => {
    mocks.getOwnedBookIdsFromCookies.mockResolvedValue([]);
    mocks.getShelfRows.mockReturnValue([]);

    const LibraryPage = (await import("@/app/library/page")).default;
    await LibraryPage({ searchParams: Promise.resolve({}) });

    expect(mocks.bookFindMany).not.toHaveBeenCalled();
  });

  it("passes storage-resolved coverImagePath into shelf rows", async () => {
    mocks.getOwnedBookIdsFromCookies.mockResolvedValue(["clxownedbookabcdefghijk1"]);
    mocks.bookFindMany.mockResolvedValue([
      {
        id: "clxownedbookabcdefghijk1",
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
            imageStorageKey: "books/clxownedbookabcdefghijk1/pages/page_1.png",
            imageStatus: "completed",
          },
        ],
      },
    ]);
    mocks.getShelfRows.mockReturnValue([]);

    const LibraryPage = (await import("@/app/library/page")).default;
    await LibraryPage({ searchParams: Promise.resolve({}) });

    expect(mocks.getShelfRows).toHaveBeenCalledWith(
      [
        expect.objectContaining({
          coverImagePath: "/api/books/clxownedbookabcdefghijk1/cover",
        }),
      ],
      4
    );
  });

  it("links each shelf the owner's books came from, once per shelf (F-4+)", async () => {
    const shelf = { shareUuid: "660e8400-e29b-41d4-a716-446655440000", name: "3年B組" };
    const baseBook = {
      authorName: "山田太郎",
      isLatest: true,
      illustrationStyle: "storybook",
      status: "completed",
      createdAt: new Date("2026-04-22T00:00:00.000Z"),
      pages: [],
    };
    mocks.getOwnedBookIdsFromCookies.mockResolvedValue(["b1", "b2", "b3"]);
    mocks.bookFindMany.mockResolvedValue([
      { ...baseBook, id: "b1", title: "一冊目", interview: { shelf } },
      { ...baseBook, id: "b2", title: "二冊目", interview: { shelf } },
      { ...baseBook, id: "b3", title: "棚なし", interview: { shelf: null } },
    ]);
    mocks.getShelfRows.mockReturnValue([]);

    const LibraryPage = (await import("@/app/library/page")).default;
    const tree = await LibraryPage({ searchParams: Promise.resolve({}) });

    // 非同期のサーバーコンポーネントは静的描画できないので、要素ツリーから props を拾う。
    const found: unknown[] = [];
    const walk = (node: unknown): void => {
      if (Array.isArray(node)) return node.forEach(walk);
      if (!node || typeof node !== "object" || !("props" in node)) return;
      const props = (node as { props: Record<string, unknown> }).props;
      if (Array.isArray(props.shelves)) found.push(props.shelves);
      walk(props.children);
    };
    walk(tree);

    expect(found).toEqual([[shelf]]);
  });
});
