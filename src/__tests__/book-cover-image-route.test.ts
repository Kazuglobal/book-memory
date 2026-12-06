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

  it("queries the same fallback candidates as the URL builder", async () => {
    mocks.bookFindUnique.mockResolvedValue({
      coverStorageKey: `books/${BOOK_ID}/cover.png`,
      ownerTokenSalt: "salt",
      shareLinks: [],
      pages: [],
    });

    await invoke();

    const { COVER_FALLBACK_PAGE_QUERY } = await import("@/lib/bookCover");
    expect(mocks.bookFindUnique.mock.calls[0][0].select.pages).toBe(COVER_FALLBACK_PAGE_QUERY);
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

  const withoutCover = (page: { imageStorageKey: string | null; imageStatus: string }) => ({
    coverStorageKey: null,
    ownerTokenSalt: "salt",
    shareLinks: [],
    pages: [{ id: PAGE_ID, ...page }],
  });

  it("falls back to page 1's AI picture, not the photo now on that page", async () => {
    mocks.bookFindUnique.mockResolvedValue(
      withoutCover({
        imageStorageKey: `books/${BOOK_ID}/uploads/pages/${PAGE_ID}.0123456789abcdef.png`,
        imageStatus: "completed",
      })
    );

    const response = await invoke();

    expect(response.status).toBe(200);
    expect(mocks.readPageImage).toHaveBeenCalledWith(`books/${BOOK_ID}/pages/${PAGE_ID}.png`);
  });

  it("skips an uploaded legacy page with no original and serves the next AI picture", async () => {
    const legacy = withoutCover({
      imageStorageKey: `books/${BOOK_ID}/uploads/pages/${PAGE_ID}.0123456789abcdef.png`,
      imageStatus: "completed",
    });
    const secondKey = `books/${BOOK_ID}/pages/page_2.png`;
    mocks.bookFindUnique.mockResolvedValue({
      ...legacy,
      pages: [
        ...legacy.pages,
        { id: "page_2", imageStorageKey: secondKey, imageStatus: "completed" },
      ],
    });
    mocks.readPageImage.mockResolvedValueOnce(null);

    const response = await invoke();

    expect(response.status).toBe(200);
    expect(mocks.readPageImage.mock.calls).toEqual([
      [`books/${BOOK_ID}/pages/${PAGE_ID}.png`],
      [secondKey],
    ]);
  });

  // URL を作る側（resolveCoverImagePath）が代用を選ぶ記録は、配信側も代用を返す。
  it.each(["", "../../etc/passwd", `books/${BOOK_ID}/uploads/cover.png`])(
    "falls back to page 1 when the cover key is unusable (%j)",
    async (coverStorageKey) => {
      mocks.bookFindUnique.mockResolvedValue({
        ...withoutCover({
          imageStorageKey: `books/${BOOK_ID}/pages/${PAGE_ID}.png`,
          imageStatus: "completed",
        }),
        coverStorageKey,
      });

      const response = await invoke();

      expect(response.status).toBe(200);
      expect(mocks.readPageImage).toHaveBeenCalledWith(`books/${BOOK_ID}/pages/${PAGE_ID}.png`);
    }
  );

  it.each([
    ["never got an AI picture", `books/${BOOK_ID}/uploads/pages/${PAGE_ID}.0123456789abcdef.png`, "failed"],
    ["has no storage key", null, "completed"],
  ])("has no fallback cover when page 1 %s", async (_label, imageStorageKey, imageStatus) => {
    mocks.bookFindUnique.mockResolvedValue(withoutCover({ imageStorageKey, imageStatus }));

    const response = await invoke();

    expect(response.status).toBe(404);
    expect(mocks.readPageImage).not.toHaveBeenCalled();
  });
});
