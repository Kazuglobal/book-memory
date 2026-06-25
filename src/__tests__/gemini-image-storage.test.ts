import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  bookUpdate: vi.fn(),
  bookUpdateMany: vi.fn(),
  pageFindFirst: vi.fn(),
  pageUpdate: vi.fn(),
  savePageImage: vi.fn(),
  generateContent: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    book: {
      update: mocks.bookUpdate,
      updateMany: mocks.bookUpdateMany,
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
  const originalConcurrency = process.env.GEMINI_IMAGE_CONCURRENCY;

  beforeEach(() => {
    mocks.pageFindFirst.mockResolvedValue({ id: "page_1" });
    mocks.pageUpdate.mockResolvedValue({});
    mocks.bookUpdate.mockResolvedValue({});
    mocks.bookUpdateMany.mockResolvedValue({ count: 1 });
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
    if (originalConcurrency === undefined) {
      delete process.env.GEMINI_IMAGE_CONCURRENCY;
    } else {
      process.env.GEMINI_IMAGE_CONCURRENCY = originalConcurrency;
    }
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

    expect(mocks.bookUpdateMany).toHaveBeenCalledWith({
      where: { id: "book_1", status: "generating" },
      data: { status: "partial" },
    });
  });

  it("generates page 1 first, then processes the remaining pages in chunks of 3 by default", async () => {
    delete process.env.GEMINI_IMAGE_CONCURRENCY;
    mocks.pageFindFirst.mockImplementation(({ where }) =>
      Promise.resolve({ id: `page_${where.pageIndex}` })
    );

    const { generateBookImages } = await import("@/lib/geminiImage");

    await expect(
      generateBookImages(
        "book_1",
        Array.from({ length: 5 }, (_, pageIndex) => ({
          pageIndex,
          imagePrompt: `prompt ${pageIndex}`,
        }))
      )
    ).resolves.toBe("completed");

    const updateCalls = mocks.pageUpdate.mock.calls.map(([argument]) => argument);
    const findUpdateIndex = (pageId: string, imageStatus: string) =>
      updateCalls.findIndex(
        (argument) =>
          argument.where.id === pageId &&
          argument.data.imageStatus === imageStatus
      );

    expect(findUpdateIndex("page_0", "completed")).toBeLessThan(
      findUpdateIndex("page_1", "generating")
    );
    expect(findUpdateIndex("page_1", "generating")).toBeLessThan(
      findUpdateIndex("page_4", "generating")
    );
    expect(findUpdateIndex("page_2", "generating")).toBeLessThan(
      findUpdateIndex("page_4", "generating")
    );
    expect(findUpdateIndex("page_3", "generating")).toBeLessThan(
      findUpdateIndex("page_4", "generating")
    );
    expect(findUpdateIndex("page_4", "generating")).toBeGreaterThan(
      Math.max(
        findUpdateIndex("page_1", "completed"),
        findUpdateIndex("page_2", "completed"),
        findUpdateIndex("page_3", "completed")
      )
    );
  });

  it("does not exceed 3 in-flight image requests for remaining pages by default", async () => {
    delete process.env.GEMINI_IMAGE_CONCURRENCY;
    mocks.pageFindFirst.mockImplementation(({ where }) =>
      Promise.resolve({ id: `page_${where.pageIndex}` })
    );

    let inFlightRequests = 0;
    let maxInFlightRequests = 0;
    mocks.generateContent.mockImplementation(async () => {
      inFlightRequests += 1;
      maxInFlightRequests = Math.max(maxInFlightRequests, inFlightRequests);
      await new Promise((resolve) => setTimeout(resolve, 0));
      inFlightRequests -= 1;
      return {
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
      };
    });

    const { generateBookImages } = await import("@/lib/geminiImage");

    await expect(
      generateBookImages(
        "book_1",
        Array.from({ length: 7 }, (_, pageIndex) => ({
          pageIndex,
          imagePrompt: `prompt ${pageIndex}`,
        }))
      )
    ).resolves.toBe("completed");

    expect(maxInFlightRequests).toBe(3);
  });
});
