import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  bookFindMany: vi.fn(),
  getOwnedBookIdsFromRequest: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    book: {
      findMany: mocks.bookFindMany,
    },
  },
}));

vi.mock("@/lib/bookOwnership", () => ({
  getOwnedBookIdsFromRequest: mocks.getOwnedBookIdsFromRequest,
}));

describe("GET /api/books", () => {
  afterEach(() => {
    vi.clearAllMocks();
    vi.resetModules();
  });

  it("returns an empty list when the request owns no books", async () => {
    mocks.getOwnedBookIdsFromRequest.mockResolvedValue([]);

    const { GET } = await import("@/app/api/books/route");
    const response = await GET(new Request("http://localhost/api/books"));
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json).toEqual({ success: true, data: { books: [] } });
    expect(mocks.bookFindMany).not.toHaveBeenCalled();
  });

  it("filters the list to owned latest books", async () => {
    mocks.getOwnedBookIdsFromRequest.mockResolvedValue([
      "clxownedbookabcdefghijk1",
      "clxownedbookabcdefghijk2",
    ]);
    mocks.bookFindMany.mockResolvedValue([]);

    const { GET } = await import("@/app/api/books/route");
    const response = await GET(new Request("http://localhost/api/books"));

    expect(response.status).toBe(200);
    expect(mocks.bookFindMany).toHaveBeenCalledWith({
      where: {
        id: { in: ["clxownedbookabcdefghijk1", "clxownedbookabcdefghijk2"] },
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
