import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  bookFindUnique: vi.fn(),
  shareLinkFindFirst: vi.fn(),
  shareLinkCreate: vi.fn(),
  shareLinkUpdateMany: vi.fn(),
  assertCanEditBook: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    book: {
      findUnique: mocks.bookFindUnique,
    },
    shareLink: {
      findFirst: mocks.shareLinkFindFirst,
      create: mocks.shareLinkCreate,
      updateMany: mocks.shareLinkUpdateMany,
    },
  },
}));

vi.mock("@/lib/bookOwnership", () => ({
  assertCanEditBook: mocks.assertCanEditBook,
}));

describe("/api/books/[bookId]/share", () => {
  afterEach(() => {
    vi.clearAllMocks();
    vi.resetModules();
  });

  it("returns 404 when a non-owner tries to create a share link", async () => {
    mocks.bookFindUnique.mockResolvedValue({
      id: "clxbookidvalidabcde12345",
      ownerTokenSalt: "salt_123",
    });
    mocks.assertCanEditBook.mockResolvedValue(false);

    const { POST } = await import("@/app/api/books/[bookId]/share/route");
    const response = await POST(new Request("http://localhost", { method: "POST" }), {
      params: Promise.resolve({ bookId: "clxbookidvalidabcde12345" }),
    });
    const json = await response.json();

    expect(response.status).toBe(404);
    expect(json).toEqual({
      success: false,
      error: "絵本が見つかりません",
    });
    expect(mocks.shareLinkCreate).not.toHaveBeenCalled();
  });

  it("returns 404 when a non-owner tries to change public state", async () => {
    mocks.bookFindUnique.mockResolvedValue({
      id: "clxbookidvalidabcde12345",
      ownerTokenSalt: "salt_123",
    });
    mocks.assertCanEditBook.mockResolvedValue(false);

    const { PATCH } = await import("@/app/api/books/[bookId]/share/route");
    const response = await PATCH(
      new Request("http://localhost", {
        method: "PATCH",
        body: JSON.stringify({ isPublic: false }),
      }),
      {
        params: Promise.resolve({ bookId: "clxbookidvalidabcde12345" }),
      }
    );
    const json = await response.json();

    expect(response.status).toBe(404);
    expect(json).toEqual({
      success: false,
      error: "絵本が見つかりません",
    });
    expect(mocks.shareLinkUpdateMany).not.toHaveBeenCalled();
  });

  it("returns 400 for malformed public-state JSON before touching the database", async () => {
    const { PATCH } = await import("@/app/api/books/[bookId]/share/route");
    const response = await PATCH(
      new Request("http://localhost", {
        method: "PATCH",
        body: "{",
      }),
      {
        params: Promise.resolve({ bookId: "clxbookidvalidabcde12345" }),
      }
    );
    const json = await response.json();

    expect(response.status).toBe(400);
    expect(json).toEqual({
      success: false,
      error: "公開設定が正しくありません",
    });
    expect(mocks.bookFindUnique).not.toHaveBeenCalled();
    expect(mocks.shareLinkUpdateMany).not.toHaveBeenCalled();
  });

  it("returns 400 for non-boolean public state", async () => {
    const { PATCH } = await import("@/app/api/books/[bookId]/share/route");
    const response = await PATCH(
      new Request("http://localhost", {
        method: "PATCH",
        body: JSON.stringify({ isPublic: "false" }),
      }),
      {
        params: Promise.resolve({ bookId: "clxbookidvalidabcde12345" }),
      }
    );
    const json = await response.json();

    expect(response.status).toBe(400);
    expect(json).toEqual({
      success: false,
      error: "公開設定が正しくありません",
    });
    expect(mocks.bookFindUnique).not.toHaveBeenCalled();
    expect(mocks.shareLinkUpdateMany).not.toHaveBeenCalled();
  });
});
