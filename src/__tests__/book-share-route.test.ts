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

  it("returns 403 when a non-owner tries to create a share link", async () => {
    mocks.bookFindUnique.mockResolvedValue({
      id: "clxbookidvalidabcde12345",
      ownerTokenSalt: "salt_123",
    });
    mocks.assertCanEditBook.mockResolvedValue(false);

    const { POST } = await import("@/app/api/books/[bookId]/share/route");
    const response = await POST(new Request("http://localhost", { method: "POST" }), {
      params: { bookId: "clxbookidvalidabcde12345" },
    });
    const json = await response.json();

    expect(response.status).toBe(403);
    expect(json).toEqual({
      success: false,
      error: "この絵本を編集する権限がありません",
    });
    expect(mocks.shareLinkCreate).not.toHaveBeenCalled();
  });

  it("returns 403 when a non-owner tries to change public state", async () => {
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
        params: { bookId: "clxbookidvalidabcde12345" },
      }
    );
    const json = await response.json();

    expect(response.status).toBe(403);
    expect(json).toEqual({
      success: false,
      error: "この絵本を編集する権限がありません",
    });
    expect(mocks.shareLinkUpdateMany).not.toHaveBeenCalled();
  });
});
