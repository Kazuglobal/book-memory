import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  pageFindUnique: vi.fn(),
  assertCanEditBook: vi.fn(),
  readPageImage: vi.fn(),
  createSignedReadUrl: vi.fn(),
  supportsSignedReadUrls: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    page: { findUnique: mocks.pageFindUnique },
  },
}));

vi.mock("@/lib/bookOwnership", () => ({
  assertCanEditBook: mocks.assertCanEditBook,
}));

vi.mock("@/lib/storage", () => ({
  bookAssetStorage: {
    readPageImage: mocks.readPageImage,
    createSignedReadUrl: mocks.createSignedReadUrl,
  },
  supportsSignedReadUrls: mocks.supportsSignedReadUrls,
}));

const BOOK_ID = "clxbookidvalidabcde12345";
const PAGE_ID = "clxpageidvalidabcde12345";
const STORAGE_KEY = `books/${BOOK_ID}/pages/${PAGE_ID}.png`;

function buildRequest(): Request {
  return new Request(
    `http://localhost:3000/api/books/${BOOK_ID}/pages/${PAGE_ID}/image`
  );
}

function buildPageRecord(overrides: Record<string, unknown> = {}) {
  return {
    bookId: BOOK_ID,
    imageStorageKey: STORAGE_KEY,
    book: {
      ownerTokenSalt: "salt",
      shareLinks: [],
    },
    ...overrides,
  };
}

async function invokeRoute(params: { bookId: string; pageId: string }) {
  const { GET } = await import("@/app/api/books/[bookId]/pages/[pageId]/image/route");
  return GET(buildRequest(), { params: Promise.resolve(params) });
}

describe("GET /api/books/[bookId]/pages/[pageId]/image", () => {
  beforeEach(() => {
    mocks.supportsSignedReadUrls.mockReturnValue(false);
  });

  afterEach(() => {
    vi.clearAllMocks();
    vi.resetModules();
  });

  it("returns 404 for invalid ids without touching the database", async () => {
    const response = await invokeRoute({ bookId: "../etc", pageId: PAGE_ID });

    expect(response.status).toBe(404);
    expect(mocks.pageFindUnique).not.toHaveBeenCalled();
  });

  it("returns 404 when the page does not exist", async () => {
    mocks.pageFindUnique.mockResolvedValue(null);

    const response = await invokeRoute({ bookId: BOOK_ID, pageId: PAGE_ID });

    expect(response.status).toBe(404);
  });

  it("returns 404 when the page belongs to a different book", async () => {
    mocks.pageFindUnique.mockResolvedValue(
      buildPageRecord({ bookId: "clxotherbookidvalid12345" })
    );

    const response = await invokeRoute({ bookId: BOOK_ID, pageId: PAGE_ID });

    expect(response.status).toBe(404);
    expect(mocks.readPageImage).not.toHaveBeenCalled();
  });

  it("returns 404 when the page has no storage-backed image", async () => {
    mocks.pageFindUnique.mockResolvedValue(buildPageRecord({ imageStorageKey: null }));

    const response = await invokeRoute({ bookId: BOOK_ID, pageId: PAGE_ID });

    expect(response.status).toBe(404);
  });

  it("streams the image for the owner even without a live share link", async () => {
    mocks.pageFindUnique.mockResolvedValue(buildPageRecord());
    mocks.assertCanEditBook.mockResolvedValue(true);
    mocks.readPageImage.mockResolvedValue({
      bytes: new Uint8Array([1, 2, 3]),
      contentType: "image/png",
    });

    const response = await invokeRoute({ bookId: BOOK_ID, pageId: PAGE_ID });

    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("image/png");
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(
      new Uint8Array([1, 2, 3])
    );
    expect(mocks.readPageImage).toHaveBeenCalledWith(STORAGE_KEY);
  });

  it("streams the image for anonymous visitors while a public share link is live", async () => {
    mocks.pageFindUnique.mockResolvedValue(
      buildPageRecord({
        book: { ownerTokenSalt: "salt", shareLinks: [{ id: "share_1" }] },
      })
    );
    mocks.assertCanEditBook.mockResolvedValue(false);
    mocks.readPageImage.mockResolvedValue({
      bytes: new Uint8Array([9]),
      contentType: "image/png",
    });

    const response = await invokeRoute({ bookId: BOOK_ID, pageId: PAGE_ID });

    expect(response.status).toBe(200);
  });

  it("returns 404 for anonymous visitors once every share link is revoked or expired", async () => {
    mocks.pageFindUnique.mockResolvedValue(buildPageRecord());
    mocks.assertCanEditBook.mockResolvedValue(false);

    const response = await invokeRoute({ bookId: BOOK_ID, pageId: PAGE_ID });

    expect(response.status).toBe(404);
    expect(mocks.readPageImage).not.toHaveBeenCalled();
  });

  it("returns 404 when the stored key belongs to another authorized record", async () => {
    mocks.pageFindUnique.mockResolvedValue(
      buildPageRecord({
        imageStorageKey: `books/clxotherbookidvalid12345/pages/${PAGE_ID}.png`,
      })
    );
    mocks.assertCanEditBook.mockResolvedValue(true);

    const response = await invokeRoute({ bookId: BOOK_ID, pageId: PAGE_ID });

    expect(response.status).toBe(404);
    expect(mocks.assertCanEditBook).not.toHaveBeenCalled();
    expect(mocks.readPageImage).not.toHaveBeenCalled();
  });

  it("redirects to a short-lived signed URL when the driver supports signing", async () => {
    mocks.pageFindUnique.mockResolvedValue(buildPageRecord());
    mocks.assertCanEditBook.mockResolvedValue(true);
    mocks.supportsSignedReadUrls.mockReturnValue(true);
    mocks.createSignedReadUrl.mockResolvedValue(
      "https://storage.example.com/object/sign/key?token=abc"
    );

    const response = await invokeRoute({ bookId: BOOK_ID, pageId: PAGE_ID });

    expect(response.status).toBe(302);
    expect(response.headers.get("Location")).toBe(
      "https://storage.example.com/object/sign/key?token=abc"
    );
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(mocks.createSignedReadUrl).toHaveBeenCalledWith(STORAGE_KEY, 300);
    expect(mocks.readPageImage).not.toHaveBeenCalled();
  });

  it("falls back to streaming when signing returns null", async () => {
    mocks.pageFindUnique.mockResolvedValue(buildPageRecord());
    mocks.assertCanEditBook.mockResolvedValue(true);
    mocks.supportsSignedReadUrls.mockReturnValue(true);
    mocks.createSignedReadUrl.mockResolvedValue(null);
    mocks.readPageImage.mockResolvedValue({
      bytes: new Uint8Array([7]),
      contentType: "image/png",
    });

    const response = await invokeRoute({ bookId: BOOK_ID, pageId: PAGE_ID });

    expect(response.status).toBe(200);
  });

  it("returns 404 when the stored object is missing", async () => {
    mocks.pageFindUnique.mockResolvedValue(buildPageRecord());
    mocks.assertCanEditBook.mockResolvedValue(true);
    mocks.readPageImage.mockResolvedValue(null);

    const response = await invokeRoute({ bookId: BOOK_ID, pageId: PAGE_ID });

    expect(response.status).toBe(404);
  });
});
