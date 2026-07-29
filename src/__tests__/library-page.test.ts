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

  it("filters out failed books from the latest shelf query", async () => {
    mocks.getOwnedBookIdsFromCookies.mockResolvedValue(["clxownedbookabcdefghijk1"]);
    mocks.bookFindMany.mockResolvedValue([]);

    const LibraryPage = (await import("@/app/library/page")).default;
    await LibraryPage({ searchParams: Promise.resolve({}) });

    expect(mocks.bookFindMany).toHaveBeenCalledWith({
      where: {
        id: { in: ["clxownedbookabcdefghijk1"] },
        isLatest: true,
        status: { in: ["completed", "partial", "generating"] },
      },
      orderBy: { createdAt: "desc" },
      include: {
        pages: {
          where: { pageIndex: 0 },
          select: { imagePath: true, imageStorageKey: true },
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
            imagePath: "/legacy/books/book_1/page-00.png",
            imageStorageKey: "books/book_1/pages/page_1.png",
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
          coverImagePath: "/api/books/book_1/pages/page_1/image",
        }),
      ],
      4
    );
  });
});
