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
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("stores imageStorageKey for successful page generations", async () => {
    const { generateBookImages } = await import("@/lib/geminiImage");

    await expect(
      generateBookImages("book_1", [{ pageIndex: 0, imagePrompt: "prompt" }])
    ).resolves.toBe("completed");

    expect(mocks.generateContent).toHaveBeenCalledWith(expect.objectContaining({
      config: expect.objectContaining({ imageConfig: { aspectRatio: "4:3" } }),
      contents: [{ parts: [{ text: expect.stringContaining("comfortably inside the frame") }] }],
    }));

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

  it("fails the forced pages on staging without calling the image model (partial-refund check)", async () => {
    vi.stubEnv("DEPLOYMENT_TIER", "staging");
    vi.stubEnv("STAGING_FORCE_IMAGE_FAILURE_PAGES", "0");
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const { generateBookImages } = await import("@/lib/geminiImage");
    await expect(
      generateBookImages("book_1", [{ pageIndex: 0, imagePrompt: "prompt" }])
    ).resolves.toBe("partial");

    expect(mocks.generateContent).not.toHaveBeenCalled();
    expect(mocks.pageUpdate).toHaveBeenLastCalledWith({
      where: { id: "page_1" },
      data: { imageStorageKey: null, imagePath: "/placeholder.svg", imageStatus: "failed" },
    });
    expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining("[FAULT_INJECTION]"));
    errorSpy.mockRestore();
    vi.unstubAllEnvs();
  });

  it("ignores the forced-failure variable when the tier is not staging", async () => {
    // (The production tier itself is covered in fault-injection.test.ts; setting
    // it here would also switch on the hosted daily-quota check.)
    vi.stubEnv("STAGING_FORCE_IMAGE_FAILURE_PAGES", "0");

    const { generateBookImages } = await import("@/lib/geminiImage");
    await expect(
      generateBookImages("book_1", [{ pageIndex: 0, imagePrompt: "prompt" }])
    ).resolves.toBe("completed");
    vi.unstubAllEnvs();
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

  it("passes the anchor page image as a visual reference to subsequent pages", async () => {
    mocks.pageFindFirst.mockImplementation(({ where }) =>
      Promise.resolve({ id: `page_${where.pageIndex}` })
    );

    const { generateBookImages } = await import("@/lib/geminiImage");

    await expect(
      generateBookImages(
        "book_1",
        Array.from({ length: 3 }, (_, pageIndex) => ({
          pageIndex,
          imagePrompt: `prompt ${pageIndex}`,
        }))
      )
    ).resolves.toBe("completed");

    const calls = mocks.generateContent.mock.calls.map(([argument]) => argument);
    expect(calls).toHaveLength(3);

    // アンカー(1ページ目)はテキストのみ
    expect(calls[0].contents[0].parts).toHaveLength(1);
    expect(calls[0].contents[0].parts[0].text).toContain("prompt 0");

    // 後続ページはアンカー画像 + 参照指示つきテキスト
    for (const call of calls.slice(1)) {
      const parts = call.contents[0].parts;
      expect(parts).toHaveLength(2);
      expect(parts[0].inlineData).toEqual({
        mimeType: "image/png",
        data: Buffer.from("png-bytes").toString("base64"),
      });
      expect(parts[1].text).toContain(
        "Do not copy the scene, composition or background"
      );
    }
  });

  it("continues without a reference image when the anchor page fails to persist", async () => {
    mocks.pageFindFirst.mockImplementation(({ where }) =>
      Promise.resolve({ id: `page_${where.pageIndex}` })
    );
    // アンカーページの保存だけ失敗させる（生成リトライを経由しない失敗経路）
    mocks.savePageImage
      .mockRejectedValueOnce(new Error("storage down"))
      .mockResolvedValue({ storageKey: "books/book_1/pages/page_x.png" });

    const { generateBookImages } = await import("@/lib/geminiImage");

    await expect(
      generateBookImages(
        "book_1",
        Array.from({ length: 3 }, (_, pageIndex) => ({
          pageIndex,
          imagePrompt: `prompt ${pageIndex}`,
        }))
      )
    ).resolves.toBe("partial");

    const calls = mocks.generateContent.mock.calls.map(([argument]) => argument);
    expect(calls).toHaveLength(3);
    for (const call of calls) {
      expect(call.contents[0].parts).toHaveLength(1);
      expect(call.contents[0].parts[0].text).not.toContain(
        "Do not copy the scene"
      );
    }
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
