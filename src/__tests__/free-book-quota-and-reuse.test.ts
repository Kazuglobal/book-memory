import { afterEach, describe, expect, it, vi } from "vitest";
import {
  FREE_BOOK_DAILY_LIMIT_DEFAULT,
  FREE_BOOK_PLACEHOLDER_EMAIL,
  FREE_PLAN_KEY,
} from "@/lib/constants";

describe("Isolated FreeBookDailyQuota (300/day default)", () => {
  afterEach(async () => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    const { resetGeminiQuotaForTests } = await import("@/lib/geminiQuota");
    resetGeminiQuotaForTests();
  });

  it("defaults to 300 free books per day and isolates free slots from paid GEMINI_DAILY_CALL_LIMIT", async () => {
    const {
      getFreeBookDailyLimit,
      reserveFreeBookDailyQuota,
      consumeGeminiQuota,
      hasFreeBookDailyQuota,
      isFreeBookQuotaExceededError,
      resetGeminiQuotaForTests,
    } = await import("@/lib/geminiQuota");
    resetGeminiQuotaForTests();

    vi.stubEnv("FREE_BOOK_DAILY_LIMIT", "");
    expect(getFreeBookDailyLimit()).toBe(FREE_BOOK_DAILY_LIMIT_DEFAULT);
    expect(getFreeBookDailyLimit()).toBe(300);

    vi.stubEnv("FREE_BOOK_DAILY_LIMIT", "2");
    vi.stubEnv("GEMINI_DAILY_CALL_LIMIT", "1");

    const release = await reserveFreeBookDailyQuota();
    await reserveFreeBookDailyQuota();
    expect(await hasFreeBookDailyQuota()).toBe(false);

    const errSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    await expect(reserveFreeBookDailyQuota()).rejects.toSatisfy(
      isFreeBookQuotaExceededError
    );
    errSpy.mockRestore();

    // Paid quota is completely untouched even after the free quota is exhausted.
    await expect(consumeGeminiQuota()).resolves.toBeUndefined();

    // Releasing a slot restores capacity.
    await release();
    expect(await hasFreeBookDailyQuota()).toBe(true);
    await reserveFreeBookDailyQuota();
    await release();
    expect(await hasFreeBookDailyQuota()).toBe(false);
  });

  it("does not release a new day's slots when a previous day's request fails", async () => {
    vi.stubEnv("FREE_BOOK_DAILY_LIMIT", "1");
    const clock = vi.spyOn(Date, "now").mockReturnValue(Date.UTC(2026, 11, 3, 23, 59));
    const { hasFreeBookDailyQuota, reserveFreeBookDailyQuota } = await import("@/lib/geminiQuota");

    const releaseYesterday = await reserveFreeBookDailyQuota();
    clock.mockReturnValue(Date.UTC(2026, 11, 4));
    await reserveFreeBookDailyQuota();
    await releaseYesterday();

    expect(await hasFreeBookDailyQuota()).toBe(false);
  });
});

async function runFreeBookUpgrade({
  locale,
  freePageTexts = ["無料1ページ目", "無料2ページ目"],
}: {
  locale?: "ja" | "en";
  freePageTexts?: [string, string];
} = {}) {
  const generatedImageCalls: unknown[] = [];
  const savedImages: Array<{ bookId: string; pageId: string }> = [];
  const updatedPages: Array<{ id: string; data: unknown }> = [];
  const generateBookContent = vi.fn().mockResolvedValue({
    title: "広がった思い出",
    characterSheet: "MAIN: ...",
    pages: Array.from({ length: 6 }, (_, i) => ({
      text: `生成本文 ${i + 1}`,
      imagePrompt: `Scene ${i + 1}`,
    })),
  });
  const generateBookImages = vi.fn(async (...args: unknown[]) => {
    generatedImageCalls.push(args);
    return "completed" as const;
  });
  const generateBookCoverImage = vi.fn().mockResolvedValue({
    storageKey: "books/book_paid/cover.png",
  });

  vi.doMock("next/server", () => ({
    after: (fn: () => Promise<void>) => {
      void fn();
    },
  }));
  vi.doMock("@/lib/d1Atomic", () => ({
    isD1Runtime: () => false,
    claimPaymentAndCreateBookD1: vi.fn(),
    finalizeGeneratedBookD1: vi.fn(),
    finalizeRegeneratedBookD1: vi.fn(),
    publishGeneratedBookD1: vi.fn(),
    LatestBookConflictError: class extends Error {},
  }));
  vi.doMock("@/lib/geminiText", () => ({
    generateBookContent,
    moderateBookContent: vi.fn().mockResolvedValue({ allowed: true }),
  }));
  vi.doMock("@/lib/geminiImage", () => ({
    generateBookImages,
    generateBookCoverImage,
    readBookAnchorImage: vi.fn().mockResolvedValue(null),
  }));
  vi.doMock("@/lib/geminiClient", () => ({
    generateText: vi.fn().mockResolvedValue("cover prompt"),
  }));
  vi.doMock("@/lib/storage", () => ({
    bookAssetStorage: {
      readPageImage: vi.fn().mockResolvedValue({
        bytes: new Uint8Array([1, 2, 3, 4]),
        contentType: "image/png",
      }),
      savePageImage: vi.fn(async (input: { bookId: string; pageId: string }) => {
        savedImages.push({ bookId: input.bookId, pageId: input.pageId });
        return { storageKey: `books/${input.bookId}/pages/${input.pageId}.png` };
      }),
      deleteInterviewPreviewImage: vi.fn(),
    },
  }));
  vi.doMock("@/lib/generationLiveness", () => ({
    startGenerationKeepalive: vi.fn(async () => () => undefined),
    touchGenerationHeartbeat: vi.fn(async () => undefined),
  }));
  vi.doMock("@/lib/interviewPreviewCleanup", () => ({
    purgeInterviewPreview: vi.fn(async () => undefined),
  }));

  let pageFindManyCall = 0;
  const tx = {
    payment: {
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      update: vi.fn().mockResolvedValue({}),
    },
    book: {
      create: vi.fn().mockResolvedValue({ id: "book_paid" }),
      findFirst: vi.fn().mockResolvedValue({ id: "book_free" }),
      findUnique: vi.fn().mockResolvedValue({
        id: "book_paid",
        title: "広がった思い出",
        pages: Array.from({ length: 6 }, (_, i) => ({
          pageIndex: i,
          text: i === 0 ? "無料1ページ目" : i === 1 ? "無料2ページ目" : `生成本文 ${i + 1}`,
        })),
      }),
      update: vi.fn().mockResolvedValue({}),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
    },
    shelfBook: { deleteMany: vi.fn(), upsert: vi.fn() },
    shareLink: { findFirst: vi.fn().mockResolvedValue(null), create: vi.fn() },
  };

  vi.doMock("@/lib/prisma", () => ({
    prisma: {
      $transaction: vi.fn(async (fn: (client: typeof tx) => Promise<unknown>) => fn(tx)),
      interview: {
        findUnique: vi.fn().mockResolvedValue({
          id: "int_1",
          shelfId: null,
          authorName: "Taro",
          turns: [{ id: "t1", turnIndex: 0, role: "user", content: "思い出" }],
        }),
      },
      book: {
        findUnique: vi.fn().mockImplementation(async (args: { where: { id: string } }) => {
          if (args.where.id === "book_free") {
            return {
              id: "book_free",
              interviewId: "int_1",
              authorName: "Taro",
              illustrationStyle: "watercolor",
              payment: { plan: FREE_PLAN_KEY },
              pages: [
                {
                  pageIndex: 0,
                  text: freePageTexts[0],
                  imageStatus: "completed",
                  imageStorageKey: "books/book_free/pages/p0.png",
                },
                {
                  pageIndex: 1,
                  text: freePageTexts[1],
                  imageStatus: "completed",
                  imageStorageKey: "books/book_free/pages/p1.png",
                },
              ],
            };
          }
          return null;
        }),
        update: vi.fn().mockResolvedValue({}),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      },
      page: {
        findMany: vi.fn().mockImplementation(async () => {
          pageFindManyCall += 1;
          if (pageFindManyCall === 1) return [];
          return [
            { id: "new_p0", pageIndex: 0, imageStatus: "pending", imageStorageKey: null },
            { id: "new_p1", pageIndex: 1, imageStatus: "pending", imageStorageKey: null },
          ];
        }),
        createMany: vi.fn().mockResolvedValue({ count: 6 }),
        update: vi.fn().mockImplementation(async (args: { where: { id: string }; data: unknown }) => {
          updatedPages.push({ id: args.where.id, data: args.data });
          return {};
        }),
        count: vi.fn().mockResolvedValue(0),
      },
    },
  }));

  const { processPaymentAndGenerateBook } = await import("@/lib/processPayment");
  await processPaymentAndGenerateBook({
    paymentId: "pay_upgrade",
    stripePaymentIntentId: "pi_upgrade",
    interviewId: "int_1",
    illustrationStyle: "watercolor",
    plan: "light",
    pageCount: 6,
    type: "regenerate",
    sourceBookId: "book_free",
    ...(locale ? { locale } : {}),
  });

  await new Promise((resolve) => setTimeout(resolve, 20));

  return {
    generateBookContent,
    generateBookImages,
    generateBookCoverImage,
    generatedImageCalls,
    savedImages,
    updatedPages,
  };
}

describe("Free 2-page book generation, refund safety, recovery guard, and upgrade image reuse", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.resetModules();
  });

  it("marks failed free payments as failed without Stripe refund or manual alert", async () => {
    const paymentUpdateMany = vi.fn().mockResolvedValue({ count: 1 });
    const paymentFindUnique = vi.fn().mockResolvedValue({
      plan: FREE_PLAN_KEY,
      status: "paid_generation_failed",
      amountYen: 0,
      stripePaymentIntent: null,
      shelfPackId: null,
    });
    const stripeRefundCreate = vi.fn();

    vi.doMock("@/lib/prisma", () => ({
      prisma: {
        payment: {
          updateMany: paymentUpdateMany,
          findUnique: paymentFindUnique,
        },
      },
    }));
    vi.doMock("@/lib/stripe", () => ({
      getStripe: () => ({ refunds: { create: stripeRefundCreate } }),
    }));

    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const infoSpy = vi.spyOn(console, "info").mockImplementation(() => undefined);

    const { handleGenerationFailure, retryRefundForFailedPayment } = await import(
      "@/lib/refund"
    );

    await handleGenerationFailure("pay_free_fail");
    expect(stripeRefundCreate).not.toHaveBeenCalled();
    expect(errorSpy).not.toHaveBeenCalled();
    expect(paymentUpdateMany).toHaveBeenCalledWith({
      where: { id: "pay_free_fail", status: "paid_generation_failed" },
      data: { status: "failed" },
    });

    const outcome = await retryRefundForFailedPayment("pay_free_fail");
    expect(outcome).toBe("skipped");
    expect(errorSpy).not.toHaveBeenCalled();

    errorSpy.mockRestore();
    infoSpy.mockRestore();
  });

  it("never recovers free books by placeholder email", async () => {
    const paymentFindMany = vi.fn();
    vi.doMock("@/lib/prisma", () => ({
      prisma: {
        payment: { findMany: paymentFindMany },
      },
    }));

    const { findRecoverableBooks } = await import("@/lib/bookRecovery");
    expect(await findRecoverableBooks(FREE_BOOK_PLACEHOLDER_EMAIL)).toEqual([]);
    expect(paymentFindMany).not.toHaveBeenCalled();
  });

  it("reuses the 2 generated illustrations when upgrading a free 2-page book in the same style", async () => {
    const {
      generateBookContent,
      generateBookCoverImage,
      generatedImageCalls,
      savedImages,
      updatedPages,
    } = await runFreeBookUpgrade();


    expect(generateBookContent).toHaveBeenCalledWith(
      expect.any(Array),
      "watercolor",
      6,
      "ja",
      {
        existingOpeningPages: [
          { pageIndex: 0, text: "無料1ページ目" },
          { pageIndex: 1, text: "無料2ページ目" },
        ],
      }
    );
    expect(savedImages).toEqual([
      { bookId: "book_paid", pageId: "new_p0" },
      { bookId: "book_paid", pageId: "new_p1" },
    ]);
    expect(updatedPages).toHaveLength(2);
    expect(updatedPages[0].data).toMatchObject({ imageStatus: "completed" });
    expect(updatedPages[1].data).toMatchObject({ imageStatus: "completed" });
    expect(generatedImageCalls).toHaveLength(1);
    expect(generateBookCoverImage).toHaveBeenCalledOnce();
  });

  it("regenerates every page instead of reusing Japanese opening pages for an English upgrade", async () => {
    const { generateBookContent, savedImages, generatedImageCalls } = await runFreeBookUpgrade({
      locale: "en",
    });

    expect(generateBookContent).toHaveBeenCalledWith(expect.any(Array), "watercolor", 6, "en");
    expect(savedImages).toEqual([]);
    expect(generatedImageCalls).toHaveLength(1);
  });

  it("regenerates every page instead of reusing English opening pages for a Japanese upgrade", async () => {
    const { generateBookContent, savedImages } = await runFreeBookUpgrade({
      locale: "ja",
      freePageTexts: ["Grandpa and the river.", "We went fishing together."],
    });

    expect(generateBookContent).toHaveBeenCalledWith(expect.any(Array), "watercolor", 6);
    expect(savedImages).toEqual([]);
  });

  it("reuses English opening pages for an English upgrade", async () => {
    const { generateBookContent, savedImages } = await runFreeBookUpgrade({
      locale: "en",
      freePageTexts: ["Grandpa and the river.", "We went fishing together."],
    });

    expect(generateBookContent).toHaveBeenCalledWith(expect.any(Array), "watercolor", 6, "en", {
      existingOpeningPages: [
        { pageIndex: 0, text: "Grandpa and the river." },
        { pageIndex: 1, text: "We went fishing together." },
      ],
    });
    expect(savedImages).toHaveLength(2);
  });

  it("skips dedicated cover generation and isolates quota for free 2-page books", async () => {
    const generateBookContent = vi.fn().mockResolvedValue({
      title: "無料ミニ絵本",
      characterSheet: "MAIN: ...",
      pages: [
        { text: "1ページ目", imagePrompt: "Scene 1" },
        { text: "2ページ目", imagePrompt: "Scene 2" },
      ],
    });
    const generateBookImages = vi.fn().mockResolvedValue("completed");
    const generateBookCoverImage = vi.fn();
    const bookUpdates: Array<unknown> = [];

    vi.doMock("next/server", () => ({
      after: (fn: () => Promise<void>) => {
        void fn();
      },
    }));
    vi.doMock("@/lib/d1Atomic", () => ({
      isD1Runtime: () => false,
      claimPaymentAndCreateBookD1: vi.fn(),
      finalizeGeneratedBookD1: vi.fn(),
      finalizeRegeneratedBookD1: vi.fn(),
      publishGeneratedBookD1: vi.fn(),
      LatestBookConflictError: class extends Error {},
    }));
    vi.doMock("@/lib/geminiText", () => ({
      generateBookContent,
      moderateBookContent: vi.fn().mockResolvedValue({ allowed: true }),
    }));
    vi.doMock("@/lib/geminiImage", () => ({
      generateBookImages,
      generateBookCoverImage,
      readBookAnchorImage: vi.fn().mockResolvedValue(null),
    }));
    vi.doMock("@/lib/geminiClient", () => ({
      generateText: vi.fn(),
    }));
    vi.doMock("@/lib/generationLiveness", () => ({
      startGenerationKeepalive: vi.fn(async () => () => undefined),
      touchGenerationHeartbeat: vi.fn(async () => undefined),
    }));
    vi.doMock("@/lib/interviewPreviewCleanup", () => ({
      purgeInterviewPreview: vi.fn(async () => undefined),
    }));

    const tx = {
      payment: {
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
        update: vi.fn().mockResolvedValue({}),
      },
      book: {
        create: vi.fn().mockResolvedValue({ id: "book_free_new" }),
        updateMany: vi.fn().mockResolvedValue({ count: 0 }),
      },
    };

    vi.doMock("@/lib/prisma", () => ({
      prisma: {
        $transaction: vi.fn(async (fn: (client: typeof tx) => Promise<unknown>) => fn(tx)),
        interview: {
          findUnique: vi.fn().mockResolvedValue({
            id: "int_free",
            shelfId: null,
            authorName: "Hanako",
            turns: [{ id: "t1", turnIndex: 0, role: "user", content: "近況" }],
          }),
        },
        book: {
          update: vi.fn().mockImplementation(async (args: unknown) => {
            bookUpdates.push(args);
            return {};
          }),
          updateMany: vi.fn().mockResolvedValue({ count: 1 }),
        },
        page: {
          findMany: vi.fn().mockResolvedValue([]),
          createMany: vi.fn().mockResolvedValue({ count: 2 }),
          count: vi.fn().mockResolvedValue(0),
        },
      },
    }));

    const { processPaymentAndGenerateBook } = await import("@/lib/processPayment");
    await processPaymentAndGenerateBook({
      paymentId: "pay_free_new",
      stripePaymentIntentId: null,
      interviewId: "int_free",
      illustrationStyle: "watercolor",
      plan: FREE_PLAN_KEY,
      pageCount: 2,
      type: "initial",
    });

    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(generateBookContent).toHaveBeenCalledWith(
      expect.any(Array),
      "watercolor",
      2,
      "ja",
      { skipDailyQuota: true }
    );
    expect(generateBookImages).toHaveBeenCalledWith(
      "book_free_new",
      expect.any(Array),
      expect.objectContaining({ skipDailyQuota: true })
    );
    expect(generateBookCoverImage).not.toHaveBeenCalled();
    expect(bookUpdates).toContainEqual({
      where: { id: "book_free_new" },
      data: { coverStatus: "skipped" },
    });
  });
});

// Review 2026-12-02: an error before the book was created left the free
// Payment `pending`, because the refund path only claims `paid` rows.
describe("a free book that fails before its book exists", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.resetModules();
  });

  it("ends the payment as failed instead of leaving it pending", async () => {
    const row = {
      id: "pay_free_crash",
      status: "pending",
      plan: FREE_PLAN_KEY,
      amountYen: 0,
      stripePaymentIntent: null,
      shelfPackId: null,
      bookId: null,
    };
    vi.doMock("@/lib/prisma", () => ({
      prisma: {
        interview: { findUnique: vi.fn().mockRejectedValue(new Error("D1 unavailable")) },
        payment: {
          findUnique: vi.fn(async () => ({ ...row })),
          updateMany: vi.fn(
            async (args: { where: { status?: string }; data: { status: string } }) => {
              if (args.where.status && args.where.status !== row.status) return { count: 0 };
              row.status = args.data.status;
              return { count: 1 };
            }
          ),
        },
      },
    }));
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.spyOn(console, "info").mockImplementation(() => undefined);

    const { processPaymentAndGenerateBook } = await import("@/lib/processPayment");
    const bookId = await processPaymentAndGenerateBook({
      paymentId: row.id,
      stripePaymentIntentId: null,
      interviewId: "int_1",
      illustrationStyle: "watercolor",
      plan: FREE_PLAN_KEY,
      pageCount: 2,
    });

    expect(bookId).toBeNull();
    expect(row.status).toBe("failed");
  });
});
