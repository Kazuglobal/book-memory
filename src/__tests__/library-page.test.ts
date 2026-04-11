import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  bookFindMany: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    book: {
      findMany: mocks.bookFindMany,
    },
  },
}));

vi.mock("@/components/BookCard", () => ({
  default: () => null,
}));

vi.mock("@/components/Icons", () => ({
  BookStackIcon: () => null,
}));

vi.mock("@/lib/bookLayout", () => ({
  getShelfRows: () => [],
}));

describe("library page", () => {
  afterEach(() => {
    vi.clearAllMocks();
    vi.resetModules();
  });

  it("filters out failed books from the latest shelf query", async () => {
    mocks.bookFindMany.mockResolvedValue([]);

    const LibraryPage = (await import("@/app/library/page")).default;
    await LibraryPage();

    expect(mocks.bookFindMany).toHaveBeenCalledWith({
      where: {
        isLatest: true,
        status: { in: ["completed", "partial", "generating"] },
      },
      orderBy: { createdAt: "desc" },
      include: {
        pages: {
          where: { pageIndex: 0 },
          select: { imagePath: true },
        },
      },
    });
  });
});
