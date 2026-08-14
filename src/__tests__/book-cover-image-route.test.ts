import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  bookFindUnique: vi.fn(),
  assertCanEditBook: vi.fn(),
  readPageImage: vi.fn(),
  supportsSignedReadUrls: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: { book: { findUnique: mocks.bookFindUnique } },
}));
vi.mock("@/lib/bookOwnership", () => ({ assertCanEditBook: mocks.assertCanEditBook }));
vi.mock("@/lib/storage", () => ({
  bookAssetStorage: { readPageImage: mocks.readPageImage },
  supportsSignedReadUrls: mocks.supportsSignedReadUrls,
}));

const BOOK_ID = "clxbookidvalidabcde12345";
const PAGE_ID = "clxpageidvalidabcde12345";

async function invoke() {
  const { GET } = await import("@/app/api/books/[bookId]/cover/route");
  return GET(new Request(`https://app.example.com/api/books/${BOOK_ID}/cover`), {
    params: Promise.resolve({ bookId: BOOK_ID }),
  });
}

describe("GET /api/books/[bookId]/cover", () => {
  beforeEach(() => {
    mocks.assertCanEditBook.mockResolvedValue(true);
    mocks.supportsSignedReadUrls.mockReturnValue(false);
    mocks.readPageImage.mockResolvedValue({
      bytes: new Uint8Array([1]),
      contentType: "image/png",
    });
  });

  afterEach(() => {
    vi.clearAllMocks();
    vi.resetModules();
  });

  it("serves a cover key bound to the authorized book without caching", async () => {
    mocks.bookFindUnique.mockResolvedValue({
      coverStorageKey: `books/${BOOK_ID}/cover.png`,
      ownerTokenSalt: "salt",
      shareLinks: [],
      pages: [{ id: PAGE_ID, imageStorageKey: `books/${BOOK_ID}/pages/${PAGE_ID}.png` }],
    });

    const response = await invoke();

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
  });

  it("rejects a cover key belonging to another book", async () => {
    mocks.bookFindUnique.mockResolvedValue({
      coverStorageKey: "books/clxotherbookidvalid12345/cover.png",
      ownerTokenSalt: "salt",
      shareLinks: [],
      pages: [],
    });

    const response = await invoke();

    expect(response.status).toBe(404);
    expect(mocks.readPageImage).not.toHaveBeenCalled();
  });

  it("accepts only the selected first page as a cover fallback", async () => {
    mocks.bookFindUnique.mockResolvedValue({
      coverStorageKey: null,
      ownerTokenSalt: "salt",
      shareLinks: [],
      pages: [{ id: PAGE_ID, imageStorageKey: `books/${BOOK_ID}/pages/other_page.png` }],
    });

    const response = await invoke();

    expect(response.status).toBe(404);
    expect(mocks.readPageImage).not.toHaveBeenCalled();
  });
});
