import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const SHARE_UUID = "660e8400-e29b-41d4-a716-446655440000";
const BOOK_ID = "cbook000000000000000000001";
const SHELF_ID = "cshelf00000000000000000001";
const COMMENT_ID = "ccomment000000000000000001";

const mocks = vi.hoisted(() => ({
  shareLinkFindUnique: vi.fn(),
  bookFindUnique: vi.fn(),
  bookCommentDeleteMany: vi.fn(),
  bookCommentCount: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    shareLink: { findUnique: mocks.shareLinkFindUnique },
    book: { findUnique: mocks.bookFindUnique },
    bookComment: {
      deleteMany: mocks.bookCommentDeleteMany,
      count: mocks.bookCommentCount,
    },
  },
}));

async function ownerCookies() {
  const { createBookOwnerCookie } = await import("@/lib/bookOwnership");
  const { createShelfOwnerCookie } = await import("@/lib/shelfOwnership");
  const book = createBookOwnerCookie(BOOK_ID, "book_salt");
  const shelf = createShelfOwnerCookie(SHELF_ID, "shelf_salt");
  return {
    book: `${book.name}=${book.value}`,
    shelf: `${shelf.name}=${shelf.value}`,
  };
}

function deleteRequest(cookie?: string, commentId = COMMENT_ID) {
  return new Request(
    `http://localhost/api/share/${SHARE_UUID}/comments/${commentId}`,
    {
      method: "DELETE",
      headers: {
        origin: "http://localhost",
        ...(cookie ? { cookie } : {}),
      },
    },
  );
}

async function callDelete(request: Request, commentId = COMMENT_ID) {
  const { DELETE } = await import(
    "@/app/api/share/[uuid]/comments/[commentId]/route"
  );
  return DELETE(request, {
    params: Promise.resolve({ uuid: SHARE_UUID, commentId }),
  });
}

describe("DELETE /api/share/[uuid]/comments/[commentId] (review PR-3)", () => {
  beforeEach(() => {
    vi.stubEnv("BOOK_OWNER_SECRET", "book-owner-token-1234567890abcdef");
    vi.stubEnv("SHELF_OWNER_SECRET", "shelf-owner-token-1234567890abcdef");
    mocks.shareLinkFindUnique.mockResolvedValue({ bookId: BOOK_ID });
    mocks.bookFindUnique.mockResolvedValue({
      ownerTokenSalt: "book_salt",
      shelfBooks: [{ shelf: { id: SHELF_ID, ownerTokenSalt: "shelf_salt" } }],
    });
    mocks.bookCommentDeleteMany.mockResolvedValue({ count: 1 });
    mocks.bookCommentCount.mockResolvedValue(4);
  });

  afterEach(() => {
    vi.clearAllMocks();
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("lets the book owner delete a comment scoped to that book", async () => {
    const cookies = await ownerCookies();
    const response = await callDelete(deleteRequest(cookies.book));
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json).toEqual({
      success: true,
      data: { deletedId: COMMENT_ID, commentCount: 4 },
    });
    expect(mocks.bookCommentDeleteMany).toHaveBeenCalledWith({
      where: { id: COMMENT_ID, bookId: BOOK_ID },
    });
  });

  it("lets the organizer of the book's shelf delete a comment", async () => {
    const cookies = await ownerCookies();
    const response = await callDelete(deleteRequest(cookies.shelf));

    expect(response.status).toBe(200);
    expect(mocks.bookCommentDeleteMany).toHaveBeenCalledTimes(1);
  });

  it("denies the organizer once the book is no longer displayed on the shelf", async () => {
    // Interview.shelfId still points at the shelf, but the organizer removed
    // the ShelfBook row (or it was never published there).
    mocks.bookFindUnique.mockResolvedValue({
      ownerTokenSalt: "book_salt",
      shelfBooks: [],
    });
    const cookies = await ownerCookies();
    const response = await callDelete(deleteRequest(cookies.shelf));

    expect(response.status).toBe(404);
    expect(mocks.bookCommentDeleteMany).not.toHaveBeenCalled();
  });

  it("still lets the book owner delete when the book is on no shelf", async () => {
    mocks.bookFindUnique.mockResolvedValue({
      ownerTokenSalt: "book_salt",
      shelfBooks: [],
    });
    const cookies = await ownerCookies();
    const response = await callDelete(deleteRequest(cookies.book));

    expect(response.status).toBe(200);
  });

  it("returns 404 without touching comments for an anonymous visitor", async () => {
    const response = await callDelete(deleteRequest());

    expect(response.status).toBe(404);
    expect(mocks.bookFindUnique).not.toHaveBeenCalled();
    expect(mocks.bookCommentDeleteMany).not.toHaveBeenCalled();
  });

  it("rejects a forged owner cookie", async () => {
    const { getBookOwnerCookieName } = await import("@/lib/bookOwnership");
    const response = await callDelete(
      deleteRequest(`${getBookOwnerCookieName(BOOK_ID)}=forged`),
    );

    expect(response.status).toBe(404);
    expect(mocks.bookCommentDeleteMany).not.toHaveBeenCalled();
  });

  it("rejects the organizer of a different shelf", async () => {
    const { createShelfOwnerCookie } = await import("@/lib/shelfOwnership");
    const other = createShelfOwnerCookie(
      "cshelf00000000000000000002",
      "shelf_salt",
    );
    const response = await callDelete(
      deleteRequest(`${other.name}=${other.value}`),
    );

    expect(response.status).toBe(404);
    expect(mocks.bookCommentDeleteMany).not.toHaveBeenCalled();
  });

  it("returns 404 when the comment belongs to another book", async () => {
    mocks.bookCommentDeleteMany.mockResolvedValue({ count: 0 });
    const cookies = await ownerCookies();
    const response = await callDelete(deleteRequest(cookies.book));

    expect(response.status).toBe(404);
    expect(mocks.bookCommentCount).not.toHaveBeenCalled();
  });

  it("rejects cross-origin requests before any lookup", async () => {
    const cookies = await ownerCookies();
    const request = new Request(
      `http://localhost/api/share/${SHARE_UUID}/comments/${COMMENT_ID}`,
      {
        method: "DELETE",
        headers: { origin: "https://evil.example", cookie: cookies.book },
      },
    );
    const response = await callDelete(request);

    expect(response.status).toBe(403);
    expect(mocks.shareLinkFindUnique).not.toHaveBeenCalled();
  });

  it("rejects malformed comment ids before any lookup", async () => {
    const cookies = await ownerCookies();
    const response = await callDelete(
      deleteRequest(cookies.book, "not-a-cuid"),
      "not-a-cuid",
    );

    expect(response.status).toBe(404);
    expect(mocks.shareLinkFindUnique).not.toHaveBeenCalled();
  });
});
