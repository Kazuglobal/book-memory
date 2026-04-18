import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  bookFindUnique: vi.fn(),
  bookUpdate: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    book: {
      findUnique: mocks.bookFindUnique,
      update: mocks.bookUpdate,
    },
  },
}));

vi.mock("fs", () => ({
  existsSync: vi.fn(() => false),
  rmSync: vi.fn(),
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
});

describe("PATCH /api/books/[bookId] (title edit)", () => {
  afterEach(() => {
    vi.clearAllMocks();
    vi.resetModules();
  });

  it("returns 400 for invalid bookId", async () => {
    const { PATCH } = await import("@/app/api/books/[bookId]/route");
    const response = await PATCH(
      new Request("http://localhost", { method: "PATCH", body: JSON.stringify({ title: "新しいタイトル" }) }),
      { params: { bookId: "invalid-id" } }
    );
    expect(response.status).toBe(400);
  });

  it("returns 404 when book not found", async () => {
    mocks.bookFindUnique.mockResolvedValue(null);

    const { PATCH } = await import("@/app/api/books/[bookId]/route");
    const response = await PATCH(
      new Request("http://localhost", { method: "PATCH", body: JSON.stringify({ title: "新しいタイトル" }) }),
      { params: { bookId: "clxcompletedbookabcdef" } }
    );
    expect(response.status).toBe(404);
  });

  it("returns 400 when book is generating", async () => {
    mocks.bookFindUnique.mockResolvedValue({
      id: "clxcompletedbookabcdef",
      status: "generating",
      title: "元のタイトル",
    });

    const { PATCH } = await import("@/app/api/books/[bookId]/route");
    const response = await PATCH(
      new Request("http://localhost", { method: "PATCH", body: JSON.stringify({ title: "新しいタイトル" }) }),
      { params: { bookId: "clxcompletedbookabcdef" } }
    );
    expect(response.status).toBe(400);
  });

  it("returns 400 for empty title", async () => {
    mocks.bookFindUnique.mockResolvedValue({
      id: "clxcompletedbookabcdef",
      status: "completed",
      title: "元のタイトル",
    });

    const { PATCH } = await import("@/app/api/books/[bookId]/route");
    const response = await PATCH(
      new Request("http://localhost", { method: "PATCH", body: JSON.stringify({ title: "" }) }),
      { params: { bookId: "clxcompletedbookabcdef" } }
    );
    expect(response.status).toBe(400);
  });

  it("returns 400 for whitespace-only title", async () => {
    mocks.bookFindUnique.mockResolvedValue({
      id: "clxcompletedbookabcdef",
      status: "completed",
      title: "元のタイトル",
    });

    const { PATCH } = await import("@/app/api/books/[bookId]/route");
    const response = await PATCH(
      new Request("http://localhost", { method: "PATCH", body: JSON.stringify({ title: "   " }) }),
      { params: { bookId: "clxcompletedbookabcdef" } }
    );
    expect(response.status).toBe(400);
  });

  it("updates title successfully", async () => {
    mocks.bookFindUnique.mockResolvedValue({
      id: "clxcompletedbookabcdef",
      status: "completed",
      title: "元のタイトル",
    });
    mocks.bookUpdate.mockResolvedValue({
      id: "clxcompletedbookabcdef",
      title: "新しいタイトル",
    });

    const { PATCH } = await import("@/app/api/books/[bookId]/route");
    const response = await PATCH(
      new Request("http://localhost", { method: "PATCH", body: JSON.stringify({ title: "新しいタイトル" }) }),
      { params: { bookId: "clxcompletedbookabcdef" } }
    );
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json.success).toBe(true);
    expect(json.data.title).toBe("新しいタイトル");
  });
});
