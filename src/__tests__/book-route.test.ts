import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  bookFindUnique: vi.fn(),
  bookUpdate: vi.fn(),
  bookDelete: vi.fn(),
  assertCanEditBook: vi.fn(),
  existsSync: vi.fn(),
  rmSync: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    book: {
      findUnique: mocks.bookFindUnique,
      update: mocks.bookUpdate,
      delete: mocks.bookDelete,
    },
  },
}));

vi.mock("@/lib/bookOwnership", () => ({
  assertCanEditBook: mocks.assertCanEditBook,
}));

vi.mock("fs", () => ({
  existsSync: mocks.existsSync,
  rmSync: mocks.rmSync,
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
      illustrationStyle: "storybook",
      createdAt: new Date("2026-04-10T00:00:00.000Z"),
      authorName: "山田太郎",
      isLatest: true,
      pages: [
        {
          id: "page_1",
          pageIndex: 0,
          text: "本文",
          narration: "非公開にしたい旧フィールド",
          imagePath: "/books/book/page-1.png",
          imageStatus: "completed",
        },
      ],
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
        title: "思い出の絵本",
        illustrationStyle: "storybook",
        status: "completed",
        createdAt: "2026-04-10T00:00:00.000Z",
        authorName: "山田太郎",
        isLatest: true,
        pages: [
          {
            id: "page_1",
            pageIndex: 0,
            text: "本文",
            imagePath: "/books/book/page-1.png",
            imageStatus: "completed",
          },
        ],
      },
    });
    expect(json.data.pages[0]).not.toHaveProperty("narration");
  });
});

describe("PATCH /api/books/[bookId] (title edit)", () => {
  afterEach(() => {
    vi.clearAllMocks();
    vi.resetModules();
  });

  it("returns 403 when the requester does not own the book", async () => {
    mocks.bookFindUnique.mockResolvedValue({
      id: "clxcompletedbookabcdef",
      status: "completed",
      title: "元のタイトル",
    });
    mocks.assertCanEditBook.mockResolvedValue(false);

    const { PATCH } = await import("@/app/api/books/[bookId]/route");
    const response = await PATCH(
      new Request("http://localhost", {
        method: "PATCH",
        body: JSON.stringify({ title: "新しいタイトル" }),
      }),
      { params: { bookId: "clxcompletedbookabcdef" } }
    );
    const json = await response.json();

    expect(response.status).toBe(403);
    expect(json).toEqual({
      success: false,
      error: "この絵本を編集する権限がありません",
    });
    expect(mocks.bookUpdate).not.toHaveBeenCalled();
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
    mocks.assertCanEditBook.mockResolvedValue(true);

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
    mocks.assertCanEditBook.mockResolvedValue(true);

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
    mocks.assertCanEditBook.mockResolvedValue(true);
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

describe("DELETE /api/books/[bookId]", () => {
  afterEach(() => {
    vi.clearAllMocks();
    vi.resetModules();
  });

  it("returns 403 when the requester does not own the book", async () => {
    mocks.bookFindUnique.mockResolvedValue({
      id: "clxcompletedbookabcdef",
      ownerTokenSalt: "salt_123",
    });
    mocks.assertCanEditBook.mockResolvedValue(false);

    const { DELETE } = await import("@/app/api/books/[bookId]/route");
    const response = await DELETE(
      new Request("http://localhost", { method: "DELETE" }),
      { params: { bookId: "clxcompletedbookabcdef" } }
    );
    const json = await response.json();

    expect(response.status).toBe(403);
    expect(json).toEqual({
      success: false,
      error: "この絵本を編集する権限がありません",
    });
    expect(mocks.bookDelete).not.toHaveBeenCalled();
    expect(mocks.rmSync).not.toHaveBeenCalled();
  });
});
