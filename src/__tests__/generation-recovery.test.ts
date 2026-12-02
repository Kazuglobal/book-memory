import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Review 2026-09-02: I-1 (watchdog cron), I-2 (single requeue per stall),
// I-3 (queued books are not stale), plus the adversarial-review regressions:
// unrelated Book.updatedAt changes and never-processed books must not count as
// queue activity, and a lost book is always re-enqueued before it is refunded.

const mocks = vi.hoisted(() => ({
  bookFindFirst: vi.fn(),
  bookFindUnique: vi.fn(),
  bookFindMany: vi.fn(),
  bookUpdateMany: vi.fn(),
  paymentFindUnique: vi.fn(),
  processPaymentAndGenerateBook: vi.fn(),
  failStalledGeneration: vi.fn(),
  sessionsRetrieve: vi.fn(),
  recoverStalePendingShelfPackPayments: vi.fn(async () => ({
    scanned: 0,
    refunded: 0,
    stillFailed: 0,
    failedPaymentIds: [] as string[],
  })),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    book: {
      findFirst: mocks.bookFindFirst,
      findUnique: mocks.bookFindUnique,
      findMany: mocks.bookFindMany,
      updateMany: mocks.bookUpdateMany,
    },
    payment: { findUnique: mocks.paymentFindUnique },
  },
}));

vi.mock("@/lib/processPayment", () => ({
  GENERATING_BOOK_TITLE: { ja: "生成中の絵本", en: "Your book in progress" },
  processPaymentAndGenerateBook: mocks.processPaymentAndGenerateBook,
}));

vi.mock("@/lib/staleGeneration", () => ({
  failStalledGeneration: mocks.failStalledGeneration,
}));

vi.mock("@/lib/stripe", () => ({
  getStripe: () => ({ checkout: { sessions: { retrieve: mocks.sessionsRetrieve } } }),
}));

vi.mock("@/lib/pendingShelfPackSweep", () => ({
  recoverStalePendingShelfPackPayments: mocks.recoverStalePendingShelfPackPayments,
}));

const NOW = Date.UTC(2026, 8, 23, 12, 0, 0);
const minutesAgo = (minutes: number) => new Date(NOW - minutes * 60 * 1000);

const PAID_PAYMENT = {
  id: "pay_1",
  status: "paid",
  stripePaymentIntent: "pi_1",
  stripeSessionId: "cs_test_1",
  interviewId: "int_1",
  illustrationStyle: "watercolor",
  plan: "standard",
  pageCount: 6,
  type: "initial",
  sourceBookId: null,
};

function book(overrides: Record<string, unknown> = {}) {
  return {
    id: "book_1",
    status: "generating",
    title: "The title",
    createdAt: minutesAgo(60),
    generationHeartbeatAt: minutesAgo(20),
    generationRequeuedAt: null,
    ...overrides,
  };
}

/** Queue-wide latest heartbeat. */
function queueHeartbeat(date: Date | null) {
  mocks.bookFindFirst.mockResolvedValue(date ? { generationHeartbeatAt: date } : null);
}

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  mocks.bookUpdateMany.mockResolvedValue({ count: 1 });
  mocks.paymentFindUnique.mockResolvedValue(PAID_PAYMENT);
  mocks.processPaymentAndGenerateBook.mockResolvedValue("book_1");
  mocks.sessionsRetrieve.mockResolvedValue({ metadata: { locale: "en" } });
  mocks.failStalledGeneration.mockResolvedValue(true);
  mocks.recoverStalePendingShelfPackPayments.mockResolvedValue({
    scanned: 0,
    refunded: 0,
    stillFailed: 0,
    failedPaymentIds: [],
  });
});

afterEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
  vi.resetModules();
});

describe("decideStalledAction", () => {
  it("leaves a recently active book alone", async () => {
    const { decideStalledAction } = await import("@/lib/generationLiveness");
    await expect(
      decideStalledAction(book({ generationHeartbeatAt: minutesAgo(1) }), NOW)
    ).resolves.toBe("none");
    expect(mocks.bookFindFirst).not.toHaveBeenCalled();
  });

  it("does nothing while the queue is busy with other books (I-3)", async () => {
    queueHeartbeat(minutesAgo(1));
    const { decideStalledAction } = await import("@/lib/generationLiveness");
    await expect(decideStalledAction(book(), NOW)).resolves.toBe("none");
  });

  it("measures queue activity only from generation heartbeats", async () => {
    queueHeartbeat(minutesAgo(20));
    const { decideStalledAction } = await import("@/lib/generationLiveness");
    await decideStalledAction(book(), NOW);
    // Not Book.updatedAt (title edits), and never-processed books (NULL) are
    // excluded, so neither can mask a dead queue.
    expect(mocks.bookFindFirst).toHaveBeenCalledWith({
      where: { generationHeartbeatAt: { not: null } },
      orderBy: { generationHeartbeatAt: "desc" },
      select: { generationHeartbeatAt: true },
    });
  });

  it("re-enqueues first, even when the book has been idle for over 12 minutes", async () => {
    queueHeartbeat(minutesAgo(20));
    const { decideStalledAction } = await import("@/lib/generationLiveness");
    await expect(decideStalledAction(book(), NOW)).resolves.toBe("requeue");
  });

  it("treats a never-processed book by its creation time", async () => {
    queueHeartbeat(null);
    const { decideStalledAction } = await import("@/lib/generationLiveness");
    await expect(
      decideStalledAction(
        book({ generationHeartbeatAt: null, createdAt: minutesAgo(6) }),
        NOW
      )
    ).resolves.toBe("requeue");
  });

  it("waits for the recovery grace period after a re-enqueue", async () => {
    queueHeartbeat(minutesAgo(20));
    const { decideStalledAction } = await import("@/lib/generationLiveness");
    await expect(
      decideStalledAction(book({ generationRequeuedAt: minutesAgo(3) }), NOW)
    ).resolves.toBe("none");
  });

  it("fails only after the re-enqueue produced no progress for the grace period", async () => {
    queueHeartbeat(minutesAgo(20));
    const { decideStalledAction } = await import("@/lib/generationLiveness");
    await expect(
      decideStalledAction(book({ generationRequeuedAt: minutesAgo(8) }), NOW)
    ).resolves.toBe("fail");
  });

  it("starts a new episode (re-enqueue again) when the chain progressed after a re-enqueue", async () => {
    queueHeartbeat(minutesAgo(6));
    const { decideStalledAction } = await import("@/lib/generationLiveness");
    await expect(
      decideStalledAction(
        book({
          generationRequeuedAt: minutesAgo(30),
          generationHeartbeatAt: minutesAgo(6),
        }),
        NOW
      )
    ).resolves.toBe("requeue");
  });
});

describe("requeue cap (a book that keeps killing the Worker)", () => {
  it("stops re-enqueueing after the cap and fails once idle 12+ minutes", async () => {
    queueHeartbeat(minutesAgo(20));
    const { decideStalledAction } = await import("@/lib/generationLiveness");
    await expect(
      decideStalledAction(
        book({ generationRequeueCount: 3, generationRequeuedAt: minutesAgo(30) }),
        NOW
      )
    ).resolves.toBe("fail");
  });

  it("waits (neither requeue nor fail) at the cap while idle under 12 minutes", async () => {
    queueHeartbeat(minutesAgo(6));
    const { decideStalledAction } = await import("@/lib/generationLiveness");
    await expect(
      decideStalledAction(
        book({
          generationRequeueCount: 3,
          generationRequeuedAt: minutesAgo(30),
          generationHeartbeatAt: minutesAgo(6),
        }),
        NOW
      )
    ).resolves.toBe("none");
  });
});

describe("startGenerationKeepalive", () => {
  it("heartbeats immediately and every minute until stopped", async () => {
    vi.useFakeTimers();
    try {
      const { startGenerationKeepalive } = await import("@/lib/generationLiveness");
      const stop = await startGenerationKeepalive("book_1");
      expect(mocks.bookUpdateMany).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(3 * 60 * 1000);
      expect(mocks.bookUpdateMany).toHaveBeenCalledTimes(4);
      stop();
      await vi.advanceTimersByTimeAsync(5 * 60 * 1000);
      expect(mocks.bookUpdateMany).toHaveBeenCalledTimes(4);
      expect(mocks.bookUpdateMany).toHaveBeenLastCalledWith({
        where: { id: "book_1", status: "generating" },
        data: { generationHeartbeatAt: expect.any(Date) },
      });
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("claimGenerationRequeue", () => {
  it("compare-and-sets generationRequeuedAt from the values read", async () => {
    const { claimGenerationRequeue } = await import("@/lib/generationLiveness");
    const heartbeat = minutesAgo(20);
    await expect(
      claimGenerationRequeue({
        id: "book_1",
        status: "generating",
        createdAt: minutesAgo(60),
        generationHeartbeatAt: heartbeat,
        generationRequeuedAt: null,
      })
    ).resolves.toBe(true);
    expect(mocks.bookUpdateMany).toHaveBeenCalledWith({
      where: {
        id: "book_1",
        status: "generating",
        generationRequeuedAt: null,
        generationHeartbeatAt: heartbeat,
      },
      data: {
        generationRequeuedAt: expect.any(Date),
        generationRequeueCount: { increment: 1 },
      },
    });

    mocks.bookUpdateMany.mockResolvedValue({ count: 0 });
    await expect(
      claimGenerationRequeue({
        id: "book_1",
        status: "generating",
        createdAt: minutesAgo(60),
        generationHeartbeatAt: heartbeat,
      })
    ).resolves.toBe(false);
  });
});

describe("recoverStalledGeneration", () => {
  it("re-enqueues a stalled paid book with its purchase locale", async () => {
    mocks.bookFindUnique.mockResolvedValue(book());
    queueHeartbeat(minutesAgo(20));
    const { recoverStalledGeneration } = await import("@/lib/generationRecovery");

    await expect(recoverStalledGeneration("book_1", NOW)).resolves.toBe("requeued");
    expect(mocks.processPaymentAndGenerateBook).toHaveBeenCalledWith(
      expect.objectContaining({
        paymentId: "pay_1",
        pageCount: 6,
        locale: "en",
        requeueExisting: true,
      })
    );
  });

  it("claims before calling Stripe, so a lost claim costs no API call", async () => {
    mocks.bookFindUnique.mockResolvedValue(book());
    queueHeartbeat(minutesAgo(20));
    mocks.bookUpdateMany.mockResolvedValue({ count: 0 });
    const { recoverStalledGeneration } = await import("@/lib/generationRecovery");

    await expect(recoverStalledGeneration("book_1", NOW)).resolves.toBe("none");
    expect(mocks.sessionsRetrieve).not.toHaveBeenCalled();
    expect(mocks.processPaymentAndGenerateBook).not.toHaveBeenCalled();
  });

  it("recovers the en locale of a shelf-pack book from its placeholder title", async () => {
    mocks.bookFindUnique.mockResolvedValue(book({ title: "Your book in progress" }));
    queueHeartbeat(minutesAgo(20));
    mocks.paymentFindUnique.mockResolvedValue({
      ...PAID_PAYMENT,
      stripeSessionId: "shelfpack_123",
    });
    const { recoverStalledGeneration } = await import("@/lib/generationRecovery");

    await recoverStalledGeneration("book_1", NOW);
    expect(mocks.sessionsRetrieve).not.toHaveBeenCalled();
    expect(mocks.processPaymentAndGenerateBook).toHaveBeenCalledWith(
      expect.objectContaining({ locale: "en" })
    );
  });

  it("fails + refunds (without re-enqueueing) when recovery made no progress", async () => {
    mocks.bookFindUnique.mockResolvedValue(book({ generationRequeuedAt: minutesAgo(8) }));
    queueHeartbeat(minutesAgo(20));
    const { recoverStalledGeneration } = await import("@/lib/generationRecovery");

    await expect(recoverStalledGeneration("book_1", NOW)).resolves.toBe("failed");
    expect(mocks.failStalledGeneration).toHaveBeenCalledTimes(1);
    expect(mocks.processPaymentAndGenerateBook).not.toHaveBeenCalled();
  });

  it("does nothing while the queue is making progress", async () => {
    mocks.bookFindUnique.mockResolvedValue(book());
    queueHeartbeat(minutesAgo(0.5));
    const { recoverStalledGeneration } = await import("@/lib/generationRecovery");

    await expect(recoverStalledGeneration("book_1", NOW)).resolves.toBe("none");
    expect(mocks.processPaymentAndGenerateBook).not.toHaveBeenCalled();
    expect(mocks.failStalledGeneration).not.toHaveBeenCalled();
  });

  it("does not re-enqueue when the payment is no longer paid", async () => {
    mocks.bookFindUnique.mockResolvedValue(book());
    queueHeartbeat(minutesAgo(20));
    mocks.paymentFindUnique.mockResolvedValue({ ...PAID_PAYMENT, status: "refunded" });
    const { recoverStalledGeneration } = await import("@/lib/generationRecovery");

    await expect(recoverStalledGeneration("book_1", NOW)).resolves.toBe("none");
    expect(mocks.processPaymentAndGenerateBook).not.toHaveBeenCalled();
  });
});

describe("runGenerationWatchdog", () => {
  it("scans generating books idle 5+ minutes and reports outcomes", async () => {
    mocks.bookFindMany.mockResolvedValue([
      book({ id: "book_a", generationRequeuedAt: minutesAgo(8) }),
      book({ id: "book_b" }),
    ]);
    mocks.bookFindUnique.mockImplementation(({ where }: { where: { id: string } }) =>
      Promise.resolve(
        where.id === "book_a"
          ? book({ id: "book_a", generationRequeuedAt: minutesAgo(8) })
          : book({ id: "book_b" })
      )
    );
    queueHeartbeat(minutesAgo(20));
    const { runGenerationWatchdog } = await import("@/lib/generationWatchdog");

    await expect(runGenerationWatchdog({ now: NOW })).resolves.toEqual({
      scanned: 2,
      requeued: 1,
      failed: 1,
      pendingSeatsReturned: 0,
      pendingSeatsFailed: 0,
    });
    expect(mocks.recoverStalePendingShelfPackPayments).toHaveBeenCalledWith({
      limit: undefined,
      now: NOW,
    });
    expect(mocks.bookFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          status: "generating",
          createdAt: { lt: minutesAgo(5) },
          payment: { is: { status: "paid" } },
          OR: [
            { generationHeartbeatAt: null },
            { generationHeartbeatAt: { lt: minutesAgo(5) } },
          ],
        },
      })
    );
  });

  it("logs the routine summary at info level, and at warn only when books or pending seats were acted on", async () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => undefined);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    mocks.bookFindMany.mockResolvedValue([]);
    mocks.recoverStalePendingShelfPackPayments.mockResolvedValue({
      scanned: 0,
      refunded: 0,
      stillFailed: 0,
      failedPaymentIds: [],
    });
    const { runGenerationWatchdog } = await import("@/lib/generationWatchdog");

    await runGenerationWatchdog({ now: NOW });
    expect(info).toHaveBeenCalledWith(
      "[GENERATION_WATCHDOG] scanned=0 requeued=0 failed=0 pendingSeatsReturned=0 pendingSeatsFailed=0"
    );
    expect(warn).not.toHaveBeenCalled();
    // A quiet run must never be counted as an error in Workers Logs.
    expect(console.error).not.toHaveBeenCalledWith(
      expect.stringContaining("[GENERATION_WATCHDOG]")
    );

    mocks.bookFindMany.mockResolvedValue([book({ id: "book_b" })]);
    mocks.bookFindUnique.mockResolvedValue(book({ id: "book_b" }));
    queueHeartbeat(minutesAgo(20));
    await runGenerationWatchdog({ now: NOW });
    expect(warn).toHaveBeenCalledWith(
      "[GENERATION_WATCHDOG] scanned=1 requeued=1 failed=0 pendingSeatsReturned=0 pendingSeatsFailed=0"
    );

    mocks.bookFindMany.mockResolvedValue([]);
    mocks.recoverStalePendingShelfPackPayments.mockResolvedValueOnce({
      scanned: 2,
      refunded: 1,
      stillFailed: 1,
      failedPaymentIds: ["pay_seat_fail"],
    });
    await expect(runGenerationWatchdog({ now: NOW })).resolves.toEqual({
      scanned: 0,
      requeued: 0,
      failed: 0,
      pendingSeatsReturned: 1,
      pendingSeatsFailed: 1,
    });
    expect(warn).toHaveBeenCalledWith(
      "[GENERATION_WATCHDOG] scanned=0 requeued=0 failed=0 pendingSeatsReturned=1 pendingSeatsFailed=1"
    );
  });

  it("keeps sweeping when one book throws", async () => {
    mocks.bookFindMany.mockResolvedValue([book({ id: "book_a" }), book({ id: "book_b" })]);
    mocks.bookFindUnique
      .mockRejectedValueOnce(new Error("d1 hiccup"))
      .mockResolvedValueOnce(book({ id: "book_b" }));
    mocks.recoverStalePendingShelfPackPayments.mockResolvedValue({
      scanned: 0,
      refunded: 0,
      stillFailed: 0,
      failedPaymentIds: [],
    });
    queueHeartbeat(minutesAgo(20));
    const { runGenerationWatchdog } = await import("@/lib/generationWatchdog");

    await expect(runGenerationWatchdog({ now: NOW })).resolves.toEqual({
      scanned: 2,
      requeued: 1,
      failed: 0,
      pendingSeatsReturned: 0,
      pendingSeatsFailed: 0,
    });
  });
});
