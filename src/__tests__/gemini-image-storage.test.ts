import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  bookUpdate: vi.fn(),
  pageFindFirst: vi.fn(),
  pageUpdate: vi.fn(),
  savePageImage: vi.fn(),
  generateContent: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    book: {
      update: mocks.bookUpdate,
    },
    page: {
      findFirst: mocks.pageFindFirst,
      update: mocks.pageUpdate,
    },
  },
}));

vi.mock("@/lib/storage", () => ({
  bookAssetStorage: {
    savePageImage: mocks.savePageImage,
  },
}));

vi.mock("@/lib/geminiClient", () => ({
  getClient: () => ({
    models: {
      generateContent: mocks.generateContent,
    },
  }),
  IMAGE_MODEL: "test-model",
}));

describe("generateBookImages storage write path", () => {
  beforeEach(() => {
    mocks.pageFindFirst.mockResolvedValue({ id: "page_1" });
    mocks.pageUpdate.mockResolvedValue({});
    mocks.bookUpdate.mockResolvedValue({});
    mocks.savePageImage.mockResolvedValue({
      storageKey: "books/book_1/pages/page_1.png",
    });
    mocks.generateContent.mockResolvedValue({
      candidates: [
        {
          content: {
            parts: [
              {
                inlineData: {
                  data: Buffer.from("png-bytes").toString("base64"),
                },
              },
            ],
          },
        },
      ],
    });
  });

  afterEach(() => {
    for (const mock of Object.values(mocks)) {
      mock.mockReset();
    }
    vi.resetModules();
  });

  it("stores imageStorageKey for successful page generations", async () => {
    const { generateBookImages } = await import("@/lib/geminiImage");

    await expect(
      generateBookImages("book_1", [{ pageIndex: 0, imagePrompt: "prompt" }])
    ).resolves.toBe("completed");

    expect(mocks.savePageImage).toHaveBeenCalledWith({
      bookId: "book_1",
      pageId: "page_1",
      bytes: Buffer.from("png-bytes"),
      contentType: "image/png",
    });

    expect(mocks.pageUpdate).toHaveBeenNthCalledWith(2, {
      where: { id: "page_1" },
      data: {
        imageStorageKey: "books/book_1/pages/page_1.png",
        imagePath: null,
        imageStatus: "completed",
      },
    });
  });

  it("falls back to placeholder when storage save fails", async () => {
    mocks.savePageImage.mockRejectedValueOnce(new Error("storage down"));

    const { generateBookImages } = await import("@/lib/geminiImage");

    await expect(
      generateBookImages("book_1", [{ pageIndex: 0, imagePrompt: "prompt" }])
    ).resolves.toBe("partial");

    expect(mocks.pageUpdate).toHaveBeenNthCalledWith(2, {
      where: { id: "page_1" },
      data: {
        imageStorageKey: null,
        imagePath: "/placeholder.svg",
        imageStatus: "failed",
      },
    });

    expect(mocks.bookUpdate).toHaveBeenCalledWith({
      where: { id: "book_1" },
      data: { status: "partial" },
    });
  });
});
