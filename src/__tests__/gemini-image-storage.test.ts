import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  generateContent: vi.fn(),
  pageUpdateMany: vi.fn(),
  bookUpdate: vi.fn(),
  savePageImageBytes: vi.fn(),
  resolvePageImageUrl: vi.fn(),
}));

vi.mock("@/lib/geminiClient", () => ({
  IMAGE_MODEL: "gemini-image-test",
  getClient: () => ({
    models: {
      generateContent: mocks.generateContent,
    },
  }),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    page: {
      updateMany: mocks.pageUpdateMany,
    },
    book: {
      update: mocks.bookUpdate,
    },
  },
}));

vi.mock("@/lib/storage", () => ({
  getBookAssetStorage: () => ({
    savePageImageBytes: mocks.savePageImageBytes,
    resolvePageImageUrl: mocks.resolvePageImageUrl,
  }),
}));

describe("generateBookImages", () => {
  afterEach(() => {
    vi.clearAllMocks();
    vi.resetModules();
  });

  it("persists generated images through the storage driver and stores the resolved URL", async () => {
    mocks.generateContent.mockResolvedValue({
      candidates: [
        {
          content: {
            parts: [
              {
                inlineData: {
                  data: Buffer.from([137, 80, 78, 71]).toString("base64"),
                },
              },
            ],
          },
        },
      ],
    });
    mocks.savePageImageBytes.mockResolvedValue("books/book-123/page-00.png");
    mocks.resolvePageImageUrl.mockReturnValue("/books/book-123/page-00.png");
    mocks.pageUpdateMany.mockResolvedValue({ count: 1 });
    mocks.bookUpdate.mockResolvedValue({ id: "book-123", status: "completed" });

    const { generateBookImages } = await import("@/lib/geminiImage");
    const status = await generateBookImages("book-123", [
      { pageIndex: 0, imagePrompt: "A watercolor reunion scene" },
    ]);

    expect(mocks.savePageImageBytes).toHaveBeenCalledWith({
      bookId: "book-123",
      pageId: "page-00",
      bytes: Buffer.from([137, 80, 78, 71]),
    });
    expect(mocks.resolvePageImageUrl).toHaveBeenCalledWith("books/book-123/page-00.png");
    expect(mocks.pageUpdateMany).toHaveBeenNthCalledWith(2, {
      where: { bookId: "book-123", pageIndex: 0 },
      data: {
        imagePath: "/books/book-123/page-00.png",
        imageStatus: "completed",
      },
    });
    expect(status).toBe("completed");
  });
});
