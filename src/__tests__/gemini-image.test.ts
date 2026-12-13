import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  bookUpdate: vi.fn(),
  bookUpdateMany: vi.fn(),
  bookFindUnique: vi.fn(),
  shelfBookUpsert: vi.fn(),
  transaction: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    book: {
      update: mocks.bookUpdate,
      updateMany: mocks.bookUpdateMany,
      findUnique: mocks.bookFindUnique,
    },
    shelfBook: {
      upsert: mocks.shelfBookUpsert,
    },
    $transaction: mocks.transaction,
  },
}));

vi.mock("@/lib/vertexImageClient.mjs", () => ({
  getImageClient: vi.fn(),
  IMAGE_MODEL: "test-model",
}));

describe("persistBookGenerationStatus", () => {
  beforeEach(() => {
    mocks.bookUpdateMany.mockResolvedValue({ count: 1 });
  });

  afterEach(() => {
    for (const mock of Object.values(mocks)) {
      mock.mockReset();
    }
    vi.resetModules();
  });

  it("updates completed status and returns it", async () => {
    const { persistBookGenerationStatus } = await import("@/lib/geminiImage");

    await expect(
      persistBookGenerationStatus("book_new", "completed")
    ).resolves.toBe("completed");

    expect(mocks.bookUpdateMany).toHaveBeenCalledWith({
      where: { id: "book_new", status: "generating" },
      data: { status: "completed" },
    });
    expect(mocks.bookFindUnique).not.toHaveBeenCalled();
    expect(mocks.shelfBookUpsert).not.toHaveBeenCalled();
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it("updates failed status without touching shelf state", async () => {
    const { persistBookGenerationStatus } = await import("@/lib/geminiImage");

    await expect(
      persistBookGenerationStatus("book_failed", "failed")
    ).resolves.toBe("failed");

    expect(mocks.bookUpdateMany).toHaveBeenCalledWith({
      where: { id: "book_failed", status: "generating" },
      data: { status: "failed" },
    });
    expect(mocks.bookFindUnique).not.toHaveBeenCalled();
    expect(mocks.shelfBookUpsert).not.toHaveBeenCalled();
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it("returns null without finalizing when the watchdog already claimed the book", async () => {
    mocks.bookUpdateMany.mockResolvedValue({ count: 0 });
    const { persistBookGenerationStatus } = await import("@/lib/geminiImage");

    await expect(
      persistBookGenerationStatus("book_claimed", "completed")
    ).resolves.toBeNull();

    expect(mocks.bookFindUnique).not.toHaveBeenCalled();
    expect(mocks.shelfBookUpsert).not.toHaveBeenCalled();
    expect(mocks.transaction).not.toHaveBeenCalled();
  });
});

describe("getGeminiImageConcurrency", () => {
  const originalConcurrency = process.env.GEMINI_IMAGE_CONCURRENCY;

  afterEach(() => {
    if (originalConcurrency === undefined) {
      delete process.env.GEMINI_IMAGE_CONCURRENCY;
    } else {
      process.env.GEMINI_IMAGE_CONCURRENCY = originalConcurrency;
    }
    vi.resetModules();
  });

  it("defaults to 3 when GEMINI_IMAGE_CONCURRENCY is unset", async () => {
    delete process.env.GEMINI_IMAGE_CONCURRENCY;

    const { getGeminiImageConcurrency } = await import("@/lib/geminiImage");

    expect(getGeminiImageConcurrency()).toBe(3);
  });

  it("accepts integer values from 1 to 4", async () => {
    process.env.GEMINI_IMAGE_CONCURRENCY = "4";

    const { getGeminiImageConcurrency } = await import("@/lib/geminiImage");

    expect(getGeminiImageConcurrency()).toBe(4);
  });

  it("falls back to 3 for out-of-range values", async () => {
    process.env.GEMINI_IMAGE_CONCURRENCY = "8";

    const { getGeminiImageConcurrency } = await import("@/lib/geminiImage");

    expect(getGeminiImageConcurrency()).toBe(3);
  });
});
