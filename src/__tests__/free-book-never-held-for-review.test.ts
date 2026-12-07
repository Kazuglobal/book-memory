// Merge review (2026-12-06): main's refund review (RR3-05) writes
// refundReviewStatus="required" whenever isPartialRefundWithinLimit says no, and
// this branch's policy says no for every free mini-book ("never auto-refund").
// Callers keep free books away today; these tests pin that the writers
// themselves never put a free payment under review, even if a caller forgets.
import { afterEach, describe, expect, it, vi } from "vitest";
import { createSqliteD1 } from "@/test-utils/sqliteD1";

const BOOK_ID = "clxbookidvalidabcde12345";
const PAY_ID = "clxpayidvalidabcde123456";

describe("deleting a partial book never puts a free payment under review (D1)", () => {
  it.each([
    ["free", 0, "none"],
    ["light", 1280, "required"],
  ])("plan %s (¥%i) -> refundReviewStatus %s", async (plan, amountYen, expected) => {
    const d1 = createSqliteD1();
    d1.sqlite.exec(`
      INSERT INTO "Interview" ("id", "status", "createdAt", "updatedAt")
        VALUES ('clxintidvalidabcde12345', 'completed', datetime('now'), datetime('now'));
      INSERT INTO "Book" ("id", "interviewId", "title", "status", "isLatest", "createdAt", "updatedAt")
        VALUES ('${BOOK_ID}', 'clxintidvalidabcde12345', 'T', 'partial', 1, datetime('now'), datetime('now'));
      INSERT INTO "Payment" ("id", "interviewId", "email", "type", "illustrationStyle", "plan", "pageCount", "amountYen", "stripeSessionId", "status", "bookId", "refundReviewStatus", "createdAt", "updatedAt")
        VALUES ('${PAY_ID}', 'clxintidvalidabcde12345', 'a@b.test', 'initial', 'watercolor', '${plan}', 2, ${amountYen}, 'cs_${plan}', 'paid', '${BOOK_ID}', 'none', datetime('now'), datetime('now'));
    `);
    const { deleteBookWithAssetDeletionOutboxD1 } = await import("@/lib/pendingAssetDeletionAtomic");

    await deleteBookWithAssetDeletionOutboxD1(d1.db as unknown as D1Database, BOOK_ID, PAY_ID);

    expect(d1.sqlite.prepare('SELECT "refundReviewStatus" FROM "Payment" WHERE "id" = ?').get(PAY_ID)).toEqual({
      refundReviewStatus: expected,
    });
    expect(d1.sqlite.prepare('SELECT "id" FROM "Book" WHERE "id" = ?').get(BOOK_ID)).toBeUndefined();
  });
});

describe("deleting a partial book never puts a free payment under review (Prisma)", () => {
  afterEach(() => {
    vi.resetModules();
    vi.doUnmock("@/lib/prisma");
    vi.doUnmock("@/lib/d1Atomic");
  });

  it("only marks a payment that is not free", async () => {
    vi.resetModules(); // the D1 tests above already loaded the real module
    const updateMany = vi.fn().mockResolvedValue({ count: 0 });
    const tx = {
      payment: { updateMany },
      book: { delete: vi.fn().mockResolvedValue({}) },
      pendingAssetDeletion: { upsert: vi.fn().mockResolvedValue({}) },
    };
    vi.doMock("@/lib/prisma", () => ({
      prisma: { $transaction: vi.fn(async (fn: (client: typeof tx) => Promise<unknown>) => fn(tx)) },
    }));
    vi.doMock("@/lib/d1Atomic", async (importOriginal) => ({
      ...(await importOriginal<typeof import("@/lib/d1Atomic")>()),
      isD1Runtime: () => false,
    }));
    const { deleteBookWithAssetDeletionOutbox } = await import("@/lib/pendingAssetDeletionAtomic");

    await deleteBookWithAssetDeletionOutbox(BOOK_ID, PAY_ID);

    expect(updateMany).toHaveBeenCalledWith({
      where: { id: PAY_ID, bookId: BOOK_ID, status: "paid", plan: { not: "free" }, refundReviewStatus: "none" },
      data: { refundReviewStatus: "required" },
    });
  });
});

// Adapted from the merge reviewer's probe: the whole queue path for a partial book.
async function runPartialViaQueue(plan: string, pageCount: number) {
  const paymentUpdateMany = vi.fn().mockResolvedValue({ count: 1 });
  const paymentRow = {
    status: "paid",
    bookId: "book_x",
    plan,
    amountYen: plan === "free" ? 0 : 680,
    shelfPackId: null,
    stripePaymentIntent: plan === "free" ? null : "pi_1",
  };
  vi.doMock("@/lib/stripe", () => ({
    getStripe: () => {
      throw new Error("stripe must not be called");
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
    generateBookContent: vi.fn().mockResolvedValue({
      title: "t",
      characterSheet: "c",
      pages: Array.from({ length: pageCount }, (_, i) => ({ text: `p${i}`, imagePrompt: `s${i}` })),
    }),
    moderateBookContent: vi.fn().mockResolvedValue({ allowed: true }),
  }));
  vi.doMock("@/lib/geminiImage", () => ({
    generateBookImages: vi.fn().mockResolvedValue("completed"),
    generateBookCoverImage: vi.fn().mockResolvedValue(null),
    readBookAnchorImage: vi.fn().mockResolvedValue(null),
  }));
  vi.doMock("@/lib/geminiClient", () => ({ generateText: vi.fn() }));
  vi.doMock("@/lib/generationLiveness", () => ({
    startGenerationKeepalive: vi.fn(async () => () => undefined),
    touchGenerationHeartbeat: vi.fn(async () => undefined),
  }));
  vi.doMock("@/lib/interviewPreviewCleanup", () => ({ purgeInterviewPreview: vi.fn(async () => undefined) }));
  const tx = { book: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) } };
  vi.doMock("@/lib/prisma", () => ({
    prisma: {
      $transaction: vi.fn(async (fn: (client: typeof tx) => Promise<unknown>) => fn(tx)),
      interview: {
        findUnique: vi.fn().mockResolvedValue({
          id: "int_x",
          shelfId: null,
          authorName: "A",
          turns: [{ id: "t1", turnIndex: 0, role: "user", content: "x" }],
        }),
      },
      book: {
        findUnique: vi.fn().mockResolvedValue({ id: "book_x", status: "generating", title: "t", pages: [] }),
        update: vi.fn().mockResolvedValue({}),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      },
      page: {
        findMany: vi.fn().mockResolvedValue([]),
        createMany: vi.fn().mockResolvedValue({ count: pageCount }),
        update: vi.fn(),
        count: vi.fn().mockResolvedValue(1), // one page ended without an image -> "partial"
      },
      payment: {
        findUnique: vi.fn().mockResolvedValue(paymentRow),
        updateMany: paymentUpdateMany,
        update: vi.fn(),
        count: vi.fn().mockResolvedValue(0),
      },
    },
  }));
  const errSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  vi.spyOn(console, "info").mockImplementation(() => undefined);
  const { processBookGenerationQueueJob } = await import("@/lib/processPayment");
  await processBookGenerationQueueJob({
    type: "generate",
    paymentId: "pay_x",
    bookId: "book_x",
    interviewId: "int_x",
    shelfId: null,
    sourceBookId: null,
    illustrationStyle: "watercolor",
    plan,
    pageCount,
    locale: "ja",
    pageStart: 0,
    pageEnd: pageCount,
  } as never);
  return {
    calls: paymentUpdateMany.mock.calls.map((c) => c[0]),
    errors: errSpy.mock.calls.map((c) => String(c[0])),
  };
}

describe("a partial book from the generation queue", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.resetModules();
  });

  it("holds a paid light book for review", async () => {
    const { calls, errors } = await runPartialViaQueue("light", 6);
    expect(calls).toContainEqual({
      where: { id: "pay_x", status: "paid", plan: { not: "free" }, refundReviewStatus: "none" },
      data: { refundReviewStatus: "required" },
    });
    expect(errors.some((e) => e.includes("[ALERT][partial_refund_review]"))).toBe(true);
  });

  it("writes nothing and raises no alert for a free 2-page book", async () => {
    const { calls, errors } = await runPartialViaQueue("free", 2);
    expect(calls).toEqual([]);
    expect(errors.filter((e) => e.includes("[ALERT]"))).toEqual([]);
  });
});
