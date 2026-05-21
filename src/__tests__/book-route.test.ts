import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  bookFindUnique: vi.fn(),
  bookDelete: vi.fn(),
  deleteBookAssets: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    book: {
      findUnique: mocks.bookFindUnique,
      delete: mocks.bookDelete,
    },
  },
}));

vi.mock("@/lib/storage", () => ({
  getBookAssetStorage: () => ({
    deleteBookAssets: mocks.deleteBookAssets,
  }),
}));

describe("book route", () => {
  afterEach(() => {
    vi.clearAllMocks();
    vi.resetModules();
  });

  it("returns 404 for failed books", async () => {
    mocks.bookFindUnique.mockResolvedValue({
      id: "clxfailedbookabcdefghij",
      status: "failed",
      pages: [],
    });

    const { GET } = await import("@/app/api/books/[bookId]/route");
    const response = await GET(new Request("http://localhost/api/books/clxfailedbookabcdefghij"), {
      params: { bookId: "clxfailedbookabcdefghij" },
    });
    const json = await response.json();

    expect(response.status).toBe(404);
    expect(json).toEqual({
      success: false,
      error: "絵本が見つかりません",
    });
  });

  it("returns non-failed books", async () => {
    mocks.bookFindUnique.mockResolvedValue({
      id: "clxcompletedbookabcdef",
      status: "completed",
      title: "思い出の絵本",
      pages: [],
    });

    const { GET } = await import("@/app/api/books/[bookId]/route");
    const response = await GET(new Request("http://localhost/api/books/clxcompletedbookabcdef"), {
      params: { bookId: "clxcompletedbookabcdef" },
    });
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json).toEqual({
      success: true,
      data: {
        id: "clxcompletedbookabcdef",
        status: "completed",
        title: "思い出の絵本",
        pages: [],
      },
    });
  });

  it("deletes stored assets before deleting the book row", async () => {
    mocks.bookFindUnique.mockResolvedValue({
      id: "clxcompletedbookabcdef",
      status: "completed",
    });
    mocks.deleteBookAssets.mockResolvedValue(undefined);
    mocks.bookDelete.mockResolvedValue({ id: "clxcompletedbookabcdef" });

    const { DELETE } = await import("@/app/api/books/[bookId]/route");
    const response = await DELETE(new Request("http://localhost/api/books/clxcompletedbookabcdef"), {
      params: { bookId: "clxcompletedbookabcdef" },
    });
    const json = await response.json();

    expect(mocks.deleteBookAssets).toHaveBeenCalledWith("clxcompletedbookabcdef");
    expect(mocks.bookDelete).toHaveBeenCalledWith({
      where: { id: "clxcompletedbookabcdef" },
    });
    expect(response.status).toBe(200);
    expect(json).toEqual({ success: true, data: { deleted: true } });
  });
});
