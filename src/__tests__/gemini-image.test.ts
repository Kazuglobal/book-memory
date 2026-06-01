import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  bookUpdate: vi.fn(),
  bookFindUnique: vi.fn(),
  shelfBookUpsert: vi.fn(),
  transaction: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    book: {
      update: mocks.bookUpdate,
      findUnique: mocks.bookFindUnique,
    },
    shelfBook: {
      upsert: mocks.shelfBookUpsert,
    },
    $transaction: mocks.transaction,
  },
}));

vi.mock("@/lib/geminiClient", () => ({
  getClient: vi.fn(),
  IMAGE_MODEL: "test-model",
}));

describe("persistBookGenerationStatus", () => {
  beforeEach(() => {
    mocks.bookUpdate.mockResolvedValue({});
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

    expect(mocks.bookUpdate).toHaveBeenCalledWith({
      where: { id: "book_new" },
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

    expect(mocks.bookUpdate).toHaveBeenCalledWith({
      where: { id: "book_failed" },
      data: { status: "failed" },
    });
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
