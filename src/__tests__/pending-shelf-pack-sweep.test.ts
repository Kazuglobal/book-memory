import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  paymentFindMany: vi.fn(),
  paymentUpdateMany: vi.fn(),
  retryRefundForFailedPayment: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    payment: {
      findMany: mocks.paymentFindMany,
      updateMany: mocks.paymentUpdateMany,
    },
  },
}));

vi.mock("@/lib/refund", () => ({
  retryRefundForFailedPayment: mocks.retryRefundForFailedPayment,
}));

describe("recoverStalePendingShelfPackPayments (RR-06)", () => {
  const NOW = Date.UTC(2026, 10, 29, 12, 0, 0);

  beforeEach(() => {
    mocks.paymentFindMany.mockResolvedValue([]);
    mocks.paymentUpdateMany.mockResolvedValue({ count: 1 });
    mocks.retryRefundForFailedPayment.mockResolvedValue("refunded");
  });

  afterEach(() => {
    vi.restoreAllMocks();
    for (const mock of Object.values(mocks)) mock.mockReset();
    vi.resetModules();
  });

  it("scans only pending ¥0 shelf-pack payments with bookId=null older than 15 minutes and transitions via defensive where guard", async () => {
    mocks.paymentFindMany.mockResolvedValue([{ id: "pay_seat_1" }]);

    const { recoverStalePendingShelfPackPayments, STALE_PENDING_SHELF_PACK_MS } =
      await import("@/lib/pendingShelfPackSweep");
    const result = await recoverStalePendingShelfPackPayments({
      now: NOW,
      retryDelayMs: 0,
    });

    expect(mocks.paymentFindMany).toHaveBeenCalledWith({
      where: {
        status: "pending",
        bookId: null,
        shelfPackId: { not: null },
        amountYen: 0,
        createdAt: { lt: new Date(NOW - STALE_PENDING_SHELF_PACK_MS) },
      },
      select: { id: true },
      orderBy: { createdAt: "asc" },
      take: 100,
    });

    // Defensive where clause guarantees Stripe pending checkouts can never flip.
    expect(mocks.paymentUpdateMany).toHaveBeenCalledWith({
      where: {
        id: "pay_seat_1",
        status: "pending",
        bookId: null,
        shelfPackId: { not: null },
        amountYen: 0,
      },
      data: { status: "paid_generation_failed" },
    });

    // Unified D1 + non-D1 seat-return path.
    expect(mocks.retryRefundForFailedPayment).toHaveBeenCalledWith("pay_seat_1", {
      retryDelayMs: 0,
    });
    expect(result).toEqual({
      scanned: 1,
      refunded: 1,
      stillFailed: 0,
      failedPaymentIds: [],
    });
  });

  it("skips seat return when another caller already transitioned the pending payment", async () => {
    mocks.paymentFindMany.mockResolvedValue([{ id: "pay_raced" }]);
    mocks.paymentUpdateMany.mockResolvedValue({ count: 0 });

    const { recoverStalePendingShelfPackPayments } = await import(
      "@/lib/pendingShelfPackSweep"
    );
    const result = await recoverStalePendingShelfPackPayments({ now: NOW, retryDelayMs: 0 });

    expect(mocks.retryRefundForFailedPayment).not.toHaveBeenCalled();
    expect(result).toEqual({
      scanned: 1,
      refunded: 0,
      stillFailed: 0,
      failedPaymentIds: [],
    });
  });

  it("counts stillFailed, records post-flip failedPaymentIds, and keeps sweeping across pre-flip and post-flip errors", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    mocks.paymentFindMany.mockResolvedValue([
      { id: "pay_preflip_throw" },
      { id: "pay_fail" },
      { id: "pay_throw" },
      { id: "pay_ok" },
    ]);
    mocks.paymentUpdateMany
      .mockRejectedValueOnce(new Error("d1 write timeout"))
      .mockResolvedValue({ count: 1 });
    mocks.retryRefundForFailedPayment
      .mockResolvedValueOnce("still_failed")
      .mockRejectedValueOnce(new Error("d1 down"))
      .mockResolvedValueOnce("refunded");

    const { recoverStalePendingShelfPackPayments } = await import(
      "@/lib/pendingShelfPackSweep"
    );
    const result = await recoverStalePendingShelfPackPayments({ now: NOW, retryDelayMs: 0 });

    expect(result).toEqual({
      scanned: 4,
      refunded: 1,
      stillFailed: 3,
      failedPaymentIds: ["pay_fail", "pay_throw"],
    });
    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining("[ALERT][pending_shelf_pack_sweep_failed] paymentId=pay_preflip_throw"),
      expect.any(Error)
    );
    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining("[ALERT][pending_shelf_pack_sweep_failed] paymentId=pay_throw"),
      expect.any(Error)
    );
  });
});
