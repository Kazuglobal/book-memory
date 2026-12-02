import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MAX_PAGE_TEXT_LENGTH } from "@/lib/validation";

const mocks = vi.hoisted(() => ({
  pageFindFirst: vi.fn(),
  pageUpdate: vi.fn(),
  assertCanEditBook: vi.fn(),
  bookFindUnique: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    page: {
      findFirst: mocks.pageFindFirst,
      update: mocks.pageUpdate,
    },
    book: { findUnique: mocks.bookFindUnique },
    $transaction: async (fn: (tx: unknown) => unknown) => fn({ book: { findUnique: mocks.bookFindUnique }, page: { update: mocks.pageUpdate } }),
  },
}));

vi.mock("@/lib/bookOwnership", () => ({
  assertCanEditBook: mocks.assertCanEditBook,
}));

const VALID_BOOK_ID = "clxbookidvalidabcde12345";
const VALID_PAGE_ID = "clxpageidvalidabcde12345";

const completedBook = {
  id: VALID_BOOK_ID,
  status: "completed",
  title: "テスト絵本",
};

const validPage = {
  id: VALID_PAGE_ID,
  bookId: VALID_BOOK_ID,
  pageIndex: 0,
  text: "元のテキスト",
  narration: "元のナレーション",
  book: completedBook,
};

function makeRequest(body: unknown) {
  return new Request("http://localhost", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("PATCH /api/books/[bookId]/pages/[pageId]", () => {
  beforeEach(() => mocks.bookFindUnique.mockResolvedValue({ ...completedBook, pages: [validPage], shareLinks: [] }));
  afterEach(() => {
    vi.clearAllMocks();
    vi.resetModules();
  });

  it("returns 400 for invalid bookId", async () => {
    const { PATCH } = await import("@/app/api/books/[bookId]/pages/[pageId]/route");
    const response = await PATCH(makeRequest({ text: "新しいテキスト" }), {
      params: Promise.resolve({ bookId: "invalid-id", pageId: VALID_PAGE_ID }),
    });
    expect(response.status).toBe(400);
  });

  it("returns 400 for invalid pageId", async () => {
    const { PATCH } = await import("@/app/api/books/[bookId]/pages/[pageId]/route");
    const response = await PATCH(makeRequest({ text: "新しいテキスト" }), {
      params: Promise.resolve({ bookId: VALID_BOOK_ID, pageId: "invalid-id" }),
    });
    expect(response.status).toBe(400);
  });

  it("returns 404 when page not found", async () => {
    mocks.pageFindFirst.mockResolvedValue(null);

    const { PATCH } = await import("@/app/api/books/[bookId]/pages/[pageId]/route");
    const response = await PATCH(makeRequest({ text: "新しいテキスト" }), {
      params: Promise.resolve({ bookId: VALID_BOOK_ID, pageId: VALID_PAGE_ID }),
    });
    expect(response.status).toBe(404);
  });

  it("returns 404 when page belongs to different book", async () => {
    mocks.pageFindFirst.mockResolvedValue({
      ...validPage,
      bookId: "clxdifferentbookidabcde",
    });

    const { PATCH } = await import("@/app/api/books/[bookId]/pages/[pageId]/route");
    const response = await PATCH(makeRequest({ text: "新しいテキスト" }), {
      params: Promise.resolve({ bookId: VALID_BOOK_ID, pageId: VALID_PAGE_ID }),
    });
    expect(response.status).toBe(404);
  });

  it("returns 400 when book is generating", async () => {
    mocks.pageFindFirst.mockResolvedValue({
      ...validPage,
      book: { ...completedBook, status: "generating" },
    });

    const { PATCH } = await import("@/app/api/books/[bookId]/pages/[pageId]/route");
    const response = await PATCH(makeRequest({ text: "新しいテキスト" }), {
      params: Promise.resolve({ bookId: VALID_BOOK_ID, pageId: VALID_PAGE_ID }),
    });
    expect(response.status).toBe(400);
  });

  it("returns 400 for empty text", async () => {
    mocks.pageFindFirst.mockResolvedValue(validPage);
    mocks.assertCanEditBook.mockResolvedValue(true);

    const { PATCH } = await import("@/app/api/books/[bookId]/pages/[pageId]/route");
    const response = await PATCH(makeRequest({ text: "" }), {
      params: Promise.resolve({ bookId: VALID_BOOK_ID, pageId: VALID_PAGE_ID }),
    });
    expect(response.status).toBe(400);
  });

  it("returns 400 for whitespace-only text", async () => {
    mocks.pageFindFirst.mockResolvedValue(validPage);
    mocks.assertCanEditBook.mockResolvedValue(true);

    const { PATCH } = await import("@/app/api/books/[bookId]/pages/[pageId]/route");
    const response = await PATCH(makeRequest({ text: "   " }), {
      params: Promise.resolve({ bookId: VALID_BOOK_ID, pageId: VALID_PAGE_ID }),
    });
    expect(response.status).toBe(400);
  });

  it("returns 404 when the requester does not own the book", async () => {
    mocks.pageFindFirst.mockResolvedValue(validPage);
    mocks.assertCanEditBook.mockResolvedValue(false);

    const { PATCH } = await import("@/app/api/books/[bookId]/pages/[pageId]/route");
    const response = await PATCH(makeRequest({ text: "新しいテキスト" }), {
      params: Promise.resolve({ bookId: VALID_BOOK_ID, pageId: VALID_PAGE_ID }),
    });
    const json = await response.json();

    expect(response.status).toBe(404);
    expect(json).toEqual({
      success: false,
      error: "絵本が見つかりません",
    });
    expect(mocks.pageUpdate).not.toHaveBeenCalled();
  });

  it("returns 400 for text exceeding max length", async () => {
    mocks.pageFindFirst.mockResolvedValue(validPage);
    mocks.assertCanEditBook.mockResolvedValue(true);

    const { PATCH } = await import("@/app/api/books/[bookId]/pages/[pageId]/route");
    const response = await PATCH(
      makeRequest({ text: "あ".repeat(MAX_PAGE_TEXT_LENGTH + 1) }),
      { params: Promise.resolve({ bookId: VALID_BOOK_ID, pageId: VALID_PAGE_ID }) }
    );
    expect(response.status).toBe(400);
  });

  it("updates text and keeps narration synced to the latest text", async () => {
    mocks.pageFindFirst.mockResolvedValue(validPage);
    mocks.assertCanEditBook.mockResolvedValue(true);
    mocks.pageUpdate.mockResolvedValue({
      ...validPage,
      text: "新しいテキスト",
    });

    const { PATCH } = await import("@/app/api/books/[bookId]/pages/[pageId]/route");
    const response = await PATCH(makeRequest({ text: "新しいテキスト" }), {
      params: Promise.resolve({ bookId: VALID_BOOK_ID, pageId: VALID_PAGE_ID }),
    });
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json.success).toBe(true);
    expect(mocks.pageUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { text: "新しいテキスト" },
      })
    );
    expect(json.data).toEqual({
      id: VALID_PAGE_ID,
      pageIndex: 0,
      text: "新しいテキスト",
      imagePath: null,
      imageStatus: undefined,
      imageUploaded: false,
    });
  });

  it("ignores a narration field in the request payload", async () => {
    mocks.pageFindFirst.mockResolvedValue(validPage);
    mocks.assertCanEditBook.mockResolvedValue(true);
    mocks.pageUpdate.mockResolvedValue({
      ...validPage,
      text: "新しいテキスト",
    });

    const { PATCH } = await import("@/app/api/books/[bookId]/pages/[pageId]/route");
    const response = await PATCH(
      makeRequest({ text: "新しいテキスト", narration: "別のナレーション" }),
      { params: Promise.resolve({ bookId: VALID_BOOK_ID, pageId: VALID_PAGE_ID }) }
    );
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json.success).toBe(true);
    expect(mocks.pageUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { text: "新しいテキスト" },
      })
    );
    expect(json.data).not.toHaveProperty("narration");
  });

  it("also works when book status is partial", async () => {
    mocks.pageFindFirst.mockResolvedValue({
      ...validPage,
      book: { ...completedBook, status: "partial" },
    });
    mocks.assertCanEditBook.mockResolvedValue(true);
    mocks.pageUpdate.mockResolvedValue({
      ...validPage,
      text: "新しいテキスト",
    });

    const { PATCH } = await import("@/app/api/books/[bookId]/pages/[pageId]/route");
    const response = await PATCH(makeRequest({ text: "新しいテキスト" }), {
      params: Promise.resolve({ bookId: VALID_BOOK_ID, pageId: VALID_PAGE_ID }),
    });
    expect(response.status).toBe(200);
  });
});
