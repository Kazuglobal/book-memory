import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  paymentFindMany: vi.fn(),
  paymentUpdateMany: vi.fn(),
  retryRefundForFailedPayment: vi.fn(),
  handleGenerationFailure: vi.fn(),
  isPartialRefundWithinLimit: vi.fn(async (_paymentId: string) => true),
  recoverStalePendingShelfPackPayments: vi.fn(async () => ({
    scanned: 0,
    refunded: 0,
    stillFailed: 0,
    failedPaymentIds: [] as string[],
  })),
  paymentCount: vi.fn(async (_args: { where: { status?: string } }) => 0),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    payment: {
      findMany: mocks.paymentFindMany,
      updateMany: mocks.paymentUpdateMany,
      count: mocks.paymentCount,
    },
  },
}));

vi.mock("@/lib/partialRefundPolicy", () => ({
  isPartialRefundWithinLimit: mocks.isPartialRefundWithinLimit,
  PARTIAL_REFUND_SPIKE_THRESHOLD: 10,
}));

vi.mock("@/lib/refund", () => ({
  retryRefundForFailedPayment: mocks.retryRefundForFailedPayment,
  handleGenerationFailure: mocks.handleGenerationFailure,
}));

vi.mock("@/lib/pendingShelfPackSweep", () => ({
  recoverStalePendingShelfPackPayments: mocks.recoverStalePendingShelfPackPayments,
}));

describe("runRefundSweep", () => {
  it("keeps old held reviews visible without automatically refunding them", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.paymentFindMany.mockResolvedValue([]);
    mocks.paymentCount.mockImplementation(async (args: { where: { status?: string } }) =>
      args.where.status === "paid" ? 2 : 0
    );
    const { runRefundSweep } = await import("@/lib/refundSweep");
    const result = await runRefundSweep({ retryDelayMs: 0 });
    expect(result.manualRequired).toBe(2);
    expect(mocks.handleGenerationFailure).not.toHaveBeenCalled();
    const heldQuery = mocks.paymentCount.mock.calls.find(([args]) => args.where.status === "paid")?.[0];
    expect(heldQuery?.where).not.toHaveProperty("createdAt");
    expect(heldQuery?.where).toEqual({
      status: "paid",
      plan: { not: "free" },
      OR: [
        { refundReviewStatus: "required" },
        {
          refundReviewStatus: { not: "resolved" },
          book: {
            is: {
              status: { in: ["partial", "failed"] },
              pages: { some: { imageStatus: { in: ["failed", "pending"] } } },
            },
          },
        },
      ],
    });
  });
  beforeEach(() => {
    mocks.paymentCount.mockResolvedValue(0);
    mocks.isPartialRefundWithinLimit.mockResolvedValue(true);
    mocks.paymentFindMany.mockResolvedValue([]);
    mocks.paymentUpdateMany.mockResolvedValue({ count: 1 });
    mocks.handleGenerationFailure.mockImplementation(
      async (_id: string, opts?: { onClaimResult?: (claimed: boolean) => void }) => {
        opts?.onClaimResult?.(true);
      }
    );
    mocks.retryRefundForFailedPayment.mockResolvedValue("refunded");
    mocks.recoverStalePendingShelfPackPayments.mockResolvedValue({
      scanned: 0,
      refunded: 0,
      stillFailed: 0,
      failedPaymentIds: [],
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    for (const mock of Object.values(mocks)) {
      mock.mockReset();
    }
    vi.resetModules();
  });

  it("refunds still-paid payments whose book ended partial (tokusho: incomplete = refund)", async () => {
    mocks.paymentFindMany.mockImplementation(async (args: { where: { status: string } }) =>
      args.where.status === "paid" ? [{ id: "pay_partial" }] : []
    );

    const { runRefundSweep } = await import("@/lib/refundSweep");
    await runRefundSweep({ retryDelayMs: 0 });

    // Recent untriaged ("none") payments only, so held ("required") and resolved reviews are not re-evaluated.
    expect(mocks.paymentFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          status: "paid",
          // Free mini-books are never refunds; only untriaged ("none") rows are evaluated.
          plan: { not: "free" },
          refundReviewStatus: "none",
          createdAt: { gte: expect.any(Date) },
          book: {
            is: { status: "partial", pages: { some: { imageStatus: "failed" } } },
          },
        },
      })
    );
    expect(mocks.handleGenerationFailure).toHaveBeenCalledWith(
      "pay_partial",
      expect.objectContaining({
        retryDelayMs: 0,
        requireUnreviewed: true,
      })
    );
  });

  it("does not refund payments held by the per-payer limit and persists refundReviewStatus=required (RR3-05)", async () => {
    mocks.paymentFindMany.mockImplementation(async (args: { where: { status: string } }) =>
      args.where.status === "paid" ? [{ id: "held" }, { id: "ok" }] : []
    );
    mocks.isPartialRefundWithinLimit.mockImplementation(async (id: string) => id !== "held");

    const { runRefundSweep } = await import("@/lib/refundSweep");
    const result = await runRefundSweep({ retryDelayMs: 0 });

    expect(mocks.paymentUpdateMany).toHaveBeenCalledWith({
      where: { id: "held", status: "paid", plan: { not: "free" }, refundReviewStatus: "none" },
      data: { refundReviewStatus: "required" },
    });
    expect(mocks.handleGenerationFailure).toHaveBeenCalledTimes(1);
    expect(mocks.handleGenerationFailure).toHaveBeenCalledWith(
      "ok",
      expect.objectContaining({
        retryDelayMs: 0,
        requireUnreviewed: true,
      })
    );
    expect(result.partialRefundsIssued).toBe(1);
  });

  it("recovers stale pending shelf-pack seat payments before scanning stuck rows, excluding already-failed IDs and surfacing failures (RR-06)", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const order: string[] = [];
    mocks.recoverStalePendingShelfPackPayments.mockImplementation(async () => {
      order.push("pendingShelfPack");
      return {
        scanned: 2,
        refunded: 1,
        stillFailed: 1,
        failedPaymentIds: ["pay_seat_failed"],
      };
    });
    mocks.paymentFindMany.mockImplementation(async (args: { where: { status: string } }) => {
      if (args.where.status === "paid_generation_failed") {
        order.push("stuckScan");
        return [{ id: "pay_seat_failed" }, { id: "pay_other_stuck" }];
      }
      return [];
    });

    const { runRefundSweep } = await import("@/lib/refundSweep");
    const result = await runRefundSweep({ retryDelayMs: 0 });

    expect(order).toEqual(["pendingShelfPack", "stuckScan"]);
    // Must NOT pass SQL `notIn` (D1 caps bound params at 100 -> Prisma P2029).
    expect(mocks.paymentFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { status: "paid_generation_failed" },
        take: 201,
      })
    );
    expect(mocks.retryRefundForFailedPayment).toHaveBeenCalledTimes(1);
    expect(mocks.retryRefundForFailedPayment).toHaveBeenCalledWith("pay_other_stuck", {
      retryDelayMs: 0,
    });
    expect(result.pendingSeatsReturned).toBe(1);
    expect(result.refunded).toBe(1);
    expect(result.stillFailed).toBe(1);
    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining("[ALERT][refund_sweep_unresolved]")
    );
    errorSpy.mockRestore();
  });

  it("continues scanning stuck payments and raises unresolved alert if pending shelf-pack sweep query throws (RR-06)", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.recoverStalePendingShelfPackPayments.mockRejectedValueOnce(new Error("d1 unavailable"));
    mocks.paymentFindMany.mockImplementation(async (args: { where: { status: string } }) =>
      args.where.status === "paid_generation_failed" ? [{ id: "p_stuck" }] : []
    );

    const { runRefundSweep } = await import("@/lib/refundSweep");
    const result = await runRefundSweep({ retryDelayMs: 0 });

    expect(result.refunded).toBe(1);
    expect(result.stillFailed).toBe(1);
    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining("[ALERT][pending_shelf_pack_sweep_failed]"),
      expect.any(Error)
    );
    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining("[ALERT][refund_sweep_unresolved]")
    );
    errorSpy.mockRestore();
  });

  it("raises [ALERT][partial_refund_spike] when a day has too many partial refunds", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.paymentCount.mockResolvedValue(10);

    const { runRefundSweep } = await import("@/lib/refundSweep");
    await runRefundSweep({ retryDelayMs: 0 });

    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining("[ALERT][partial_refund_spike] 10 partial refunds")
    );
    errorSpy.mockRestore();
  });

  it("stays quiet below the spike threshold", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.paymentCount.mockResolvedValue(9);

    const { runRefundSweep } = await import("@/lib/refundSweep");
    await runRefundSweep({ retryDelayMs: 0 });

    expect(errorSpy).not.toHaveBeenCalledWith(
      expect.stringContaining("partial_refund_spike")
    );
    errorSpy.mockRestore();
  });

  it("keeps sweeping when one partial refund throws, and counts the ones issued", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.paymentFindMany.mockImplementation(async (args: { where: { status: string } }) =>
      args.where.status === "paid" ? [{ id: "p1" }, { id: "p2" }] : []
    );
    mocks.handleGenerationFailure
      .mockRejectedValueOnce(new Error("stripe down"))
      .mockImplementationOnce(
        async (_id: string, opts?: { onClaimResult?: (claimed: boolean) => void }) => {
          opts?.onClaimResult?.(true);
        }
      );

    const { runRefundSweep } = await import("@/lib/refundSweep");
    const result = await runRefundSweep({ retryDelayMs: 0 });

    expect(mocks.handleGenerationFailure).toHaveBeenCalledTimes(2);
    expect(result.partialRefundsIssued).toBe(1);
    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining("[ALERT][partial_refund_failed]"),
      expect.any(Error)
    );
    errorSpy.mockRestore();
  });

  it("does not count partialRefundsIssued when the atomic refund claim loses to a concurrent manual denial", async () => {
    mocks.paymentFindMany.mockImplementation(async (args: { where: { status: string } }) =>
      args.where.status === "paid" ? [{ id: "p_denied_concurrently" }] : []
    );
    mocks.handleGenerationFailure.mockImplementationOnce(
      async (_id: string, opts?: { onClaimResult?: (claimed: boolean) => void }) => {
        opts?.onClaimResult?.(false);
      }
    );

    const { runRefundSweep } = await import("@/lib/refundSweep");
    const result = await runRefundSweep({ retryDelayMs: 0 });

    expect(mocks.handleGenerationFailure).toHaveBeenCalledWith(
      "p_denied_concurrently",
      expect.objectContaining({
        retryDelayMs: 0,
        requireUnreviewed: true,
      })
    );
    expect(result.partialRefundsIssued).toBe(0);
  });

  it("only scans payments stuck in paid_generation_failed", async () => {
    const { runRefundSweep } = await import("@/lib/refundSweep");

    await runRefundSweep();

    expect(mocks.paymentFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { status: "paid_generation_failed" },
      })
    );
  });

  it("tallies outcomes across all stuck payments", async () => {
    mocks.paymentFindMany.mockImplementation(async (args: { where: { status: string } }) =>
      args.where.status === "paid_generation_failed"
        ? [{ id: "p1" }, { id: "p2" }, { id: "p3" }, { id: "p4" }]
        : []
    );
    mocks.retryRefundForFailedPayment
      .mockResolvedValueOnce("refunded")
      .mockResolvedValueOnce("still_failed")
      .mockResolvedValueOnce("manual_required")
      .mockResolvedValueOnce("skipped");

    const { runRefundSweep } = await import("@/lib/refundSweep");
    const result = await runRefundSweep({ retryDelayMs: 0 });

    expect(result).toEqual({
      partialRefundsIssued: 0,
      pendingSeatsReturned: 0,
      scanned: 4,
      refunded: 1,
      stillFailed: 1,
      manualRequired: 1,
    });
  });

  it("emits [ALERT][refund_sweep_unresolved] when anything remains unrefunded", async () => {
    mocks.paymentFindMany.mockResolvedValue([{ id: "p1" }]);
    mocks.retryRefundForFailedPayment.mockResolvedValue("manual_required");
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const { runRefundSweep } = await import("@/lib/refundSweep");
    await runRefundSweep({ retryDelayMs: 0 });

    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining("[ALERT][refund_sweep_unresolved]")
    );
    errorSpy.mockRestore();
  });

  it("does NOT emit the unresolved alert when the backlog is fully cleared", async () => {
    mocks.paymentFindMany.mockResolvedValue([{ id: "p1" }, { id: "p2" }]);
    mocks.retryRefundForFailedPayment.mockResolvedValue("refunded");
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const { runRefundSweep } = await import("@/lib/refundSweep");
    await runRefundSweep({ retryDelayMs: 0 });

    expect(errorSpy).not.toHaveBeenCalledWith(
      expect.stringContaining("[ALERT][refund_sweep_unresolved]")
    );
    errorSpy.mockRestore();
  });

  it("passes retryDelayMs through to each retry", async () => {
    mocks.paymentFindMany.mockResolvedValue([{ id: "p1" }]);

    const { runRefundSweep } = await import("@/lib/refundSweep");
    await runRefundSweep({ retryDelayMs: 0 });

    expect(mocks.retryRefundForFailedPayment).toHaveBeenCalledWith("p1", {
      retryDelayMs: 0,
    });
  });
});
