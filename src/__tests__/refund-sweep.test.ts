import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  paymentFindMany: vi.fn(),
  retryRefundForFailedPayment: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    payment: {
      findMany: mocks.paymentFindMany,
    },
  },
}));

vi.mock("@/lib/refund", () => ({
  retryRefundForFailedPayment: mocks.retryRefundForFailedPayment,
}));

describe("runRefundSweep", () => {
  beforeEach(() => {
    mocks.paymentFindMany.mockResolvedValue([]);
    mocks.retryRefundForFailedPayment.mockResolvedValue("refunded");
  });

  afterEach(() => {
    for (const mock of Object.values(mocks)) {
      mock.mockReset();
    }
    vi.resetModules();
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
    mocks.paymentFindMany.mockResolvedValue([
      { id: "p1" },
      { id: "p2" },
      { id: "p3" },
      { id: "p4" },
    ]);
    mocks.retryRefundForFailedPayment
      .mockResolvedValueOnce("refunded")
      .mockResolvedValueOnce("still_failed")
      .mockResolvedValueOnce("manual_required")
      .mockResolvedValueOnce("skipped");

    const { runRefundSweep } = await import("@/lib/refundSweep");
    const result = await runRefundSweep({ retryDelayMs: 0 });

    expect(result).toEqual({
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
