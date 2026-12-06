import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  paymentUpdateMany: vi.fn(),
  paymentFindUnique: vi.fn(),
  paymentUpdate: vi.fn(),
  refundsCreate: vi.fn(),
  txPaymentUpdateMany: vi.fn(),
  txShelfPackUpdateMany: vi.fn(),
  transaction: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    payment: {
      updateMany: mocks.paymentUpdateMany,
      findUnique: mocks.paymentFindUnique,
      update: mocks.paymentUpdate,
    },
    $transaction: mocks.transaction,
  },
}));

function stubTransaction() {
  mocks.transaction.mockImplementation(async (fn: (tx: unknown) => Promise<void>) =>
    fn({
      payment: { updateMany: mocks.txPaymentUpdateMany },
      shelfPack: { updateMany: mocks.txShelfPackUpdateMany },
    })
  );
}

vi.mock("@/lib/stripe", () => ({
  getStripe: () => ({
    refunds: { create: mocks.refundsCreate },
  }),
}));

describe("handleGenerationFailure", () => {
  beforeEach(() => {
    mocks.paymentUpdateMany.mockResolvedValue({ count: 1 });
    mocks.paymentFindUnique.mockResolvedValue({ stripePaymentIntent: "pi_123" });
    mocks.paymentUpdate.mockResolvedValue({});
    mocks.refundsCreate.mockResolvedValue({});
  });

  afterEach(() => {
    for (const mock of Object.values(mocks)) {
      mock.mockReset();
    }
    vi.resetModules();
  });

  it("atomically claims a paid payment before refunding", async () => {
    const { handleGenerationFailure } = await import("@/lib/refund");

    await handleGenerationFailure("pay_1");

    expect(mocks.paymentUpdateMany).toHaveBeenCalledWith({
      where: { id: "pay_1", status: "paid" },
      data: { status: "paid_generation_failed" },
    });
    expect(mocks.refundsCreate).toHaveBeenCalledWith({ payment_intent: "pi_123" });
    expect(mocks.paymentUpdate).toHaveBeenCalledWith({
      where: { id: "pay_1" },
      data: { status: "refunded", refundReviewStatus: "resolved" },
    });
  });

  it("atomically requires refundReviewStatus=none when requireUnreviewed is set (prevents racing manual denial)", async () => {
    mocks.paymentUpdateMany.mockResolvedValue({ count: 0 });
    const onClaimResult = vi.fn();
    const { handleGenerationFailure } = await import("@/lib/refund");

    await handleGenerationFailure("pay_denied", {
      requireUnreviewed: true,
      onClaimResult,
    });

    expect(mocks.paymentUpdateMany).toHaveBeenCalledWith({
      where: { id: "pay_denied", status: "paid", refundReviewStatus: "none" },
      data: { status: "paid_generation_failed" },
    });
    expect(onClaimResult).toHaveBeenCalledWith(false);
    expect(mocks.paymentFindUnique).not.toHaveBeenCalled();
    expect(mocks.refundsCreate).not.toHaveBeenCalled();
  });

  it("records a payment Stripe already refunded as refunded (review A-6)", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    mocks.refundsCreate.mockRejectedValue(
      Object.assign(new Error("Charge ch_1 has already been refunded."), {
        code: "charge_already_refunded",
      })
    );
    const { handleGenerationFailure } = await import("@/lib/refund");

    await handleGenerationFailure("pay_1");

    expect(mocks.refundsCreate).toHaveBeenCalledTimes(1);
    expect(mocks.paymentUpdate).toHaveBeenCalledWith({
      where: { id: "pay_1" },
      data: { status: "refunded", refundReviewStatus: "resolved" },
    });
  });

  it("skips the refund entirely when another caller already claimed the payment", async () => {
    mocks.paymentUpdateMany.mockResolvedValue({ count: 0 });
    const { handleGenerationFailure } = await import("@/lib/refund");

    await handleGenerationFailure("pay_2");

    expect(mocks.paymentFindUnique).not.toHaveBeenCalled();
    expect(mocks.refundsCreate).not.toHaveBeenCalled();
    expect(mocks.paymentUpdate).not.toHaveBeenCalled();
  });

  it("does not refund when there is no Stripe payment intent on record", async () => {
    mocks.paymentFindUnique.mockResolvedValue({ stripePaymentIntent: null });
    const { handleGenerationFailure } = await import("@/lib/refund");

    await handleGenerationFailure("pay_3");

    expect(mocks.refundsCreate).not.toHaveBeenCalled();
    expect(mocks.paymentUpdate).not.toHaveBeenCalled();
  });

  it("emits an [ALERT][refund_unavailable] log when payment intent is missing", async () => {
    mocks.paymentFindUnique.mockResolvedValue({ stripePaymentIntent: null });
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const { handleGenerationFailure } = await import("@/lib/refund");

    await handleGenerationFailure("pay_3");

    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining("[ALERT][refund_unavailable]")
    );
    errorSpy.mockRestore();
  });

  it("retries the Stripe refund on transient failure and still marks refunded", async () => {
    mocks.refundsCreate
      .mockRejectedValueOnce(new Error("stripe down"))
      .mockRejectedValueOnce(new Error("stripe down"))
      .mockResolvedValueOnce({});
    const { handleGenerationFailure } = await import("@/lib/refund");

    await handleGenerationFailure("pay_4", { retryDelayMs: 0 });

    expect(mocks.refundsCreate).toHaveBeenCalledTimes(3);
    expect(mocks.paymentUpdate).toHaveBeenCalledWith({
      where: { id: "pay_4" },
      data: { status: "refunded", refundReviewStatus: "resolved" },
    });
  });

  it("emits an [ALERT][refund_failed] log and keeps paid_generation_failed when all attempts fail", async () => {
    mocks.refundsCreate.mockRejectedValue(new Error("stripe down"));
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const { handleGenerationFailure } = await import("@/lib/refund");

    await handleGenerationFailure("pay_5", { retryDelayMs: 0 });

    expect(mocks.refundsCreate).toHaveBeenCalledTimes(3);
    expect(mocks.paymentUpdate).not.toHaveBeenCalled();
    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining("[ALERT][refund_failed]"),
      expect.anything()
    );
    errorSpy.mockRestore();
  });
});

describe("retryRefundForFailedPayment", () => {
  beforeEach(() => {
    mocks.paymentFindUnique.mockResolvedValue({
      status: "paid_generation_failed",
      stripePaymentIntent: "pi_123",
    });
    mocks.paymentUpdate.mockResolvedValue({});
    mocks.refundsCreate.mockResolvedValue({});
  });

  afterEach(() => {
    for (const mock of Object.values(mocks)) {
      mock.mockReset();
    }
    vi.resetModules();
  });

  it("does NOT atomically re-claim (the payment is already paid_generation_failed)", async () => {
    const { retryRefundForFailedPayment } = await import("@/lib/refund");

    await retryRefundForFailedPayment("pay_1", { retryDelayMs: 0 });

    // Unlike handleGenerationFailure, the retry must not touch updateMany — the
    // payment is already in the failed state; flipping it again would be wrong.
    expect(mocks.paymentUpdateMany).not.toHaveBeenCalled();
  });

  it("refunds and flips status to refunded, returning 'refunded'", async () => {
    const { retryRefundForFailedPayment } = await import("@/lib/refund");

    const outcome = await retryRefundForFailedPayment("pay_1", { retryDelayMs: 0 });

    expect(outcome).toBe("refunded");
    expect(mocks.refundsCreate).toHaveBeenCalledWith({ payment_intent: "pi_123" });
    expect(mocks.paymentUpdate).toHaveBeenCalledWith({
      where: { id: "pay_1" },
      data: { status: "refunded", refundReviewStatus: "resolved" },
    });
  });

  it("returns 'skipped' when the payment is no longer in paid_generation_failed", async () => {
    mocks.paymentFindUnique.mockResolvedValue({
      status: "refunded",
      stripePaymentIntent: "pi_123",
    });
    const { retryRefundForFailedPayment } = await import("@/lib/refund");

    const outcome = await retryRefundForFailedPayment("pay_2", { retryDelayMs: 0 });

    expect(outcome).toBe("skipped");
    expect(mocks.refundsCreate).not.toHaveBeenCalled();
    expect(mocks.paymentUpdate).not.toHaveBeenCalled();
  });

  it("returns 'skipped' when the payment id is unknown", async () => {
    mocks.paymentFindUnique.mockResolvedValue(null);
    const { retryRefundForFailedPayment } = await import("@/lib/refund");

    const outcome = await retryRefundForFailedPayment("pay_missing", { retryDelayMs: 0 });

    expect(outcome).toBe("skipped");
    expect(mocks.refundsCreate).not.toHaveBeenCalled();
  });

  it("returns 'manual_required' + alert when there is no payment intent", async () => {
    mocks.paymentFindUnique.mockResolvedValue({
      status: "paid_generation_failed",
      stripePaymentIntent: null,
    });
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const { retryRefundForFailedPayment } = await import("@/lib/refund");

    const outcome = await retryRefundForFailedPayment("pay_3", { retryDelayMs: 0 });

    expect(outcome).toBe("manual_required");
    expect(mocks.refundsCreate).not.toHaveBeenCalled();
    expect(mocks.paymentUpdate).not.toHaveBeenCalled();
    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining("[ALERT][refund_unavailable]")
    );
    errorSpy.mockRestore();
  });

  it("returns 'still_failed' and leaves status untouched when all attempts fail", async () => {
    mocks.refundsCreate.mockRejectedValue(new Error("stripe down"));
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const { retryRefundForFailedPayment } = await import("@/lib/refund");

    const outcome = await retryRefundForFailedPayment("pay_4", { retryDelayMs: 0 });

    expect(outcome).toBe("still_failed");
    expect(mocks.refundsCreate).toHaveBeenCalledTimes(3);
    expect(mocks.paymentUpdate).not.toHaveBeenCalled();
    errorSpy.mockRestore();
  });
});

// 監査P-3: まとめ払いシート消費(¥0決済)の「返金」= シート返却+refunded 化が
// 単一トランザクションで原子的に行われ、sweep からも回収できること。
describe("shelf-pack seat refunds (audit P-3)", () => {
  const seatPayment = {
    status: "paid_generation_failed",
    stripePaymentIntent: null,
    shelfPackId: "pack_1",
    amountYen: 0,
  };

  beforeEach(() => {
    mocks.paymentUpdateMany.mockResolvedValue({ count: 1 });
    mocks.paymentFindUnique.mockResolvedValue(seatPayment);
    mocks.txPaymentUpdateMany.mockResolvedValue({ count: 1 });
    mocks.txShelfPackUpdateMany.mockResolvedValue({ count: 1 });
    stubTransaction();
  });

  afterEach(() => {
    for (const mock of Object.values(mocks)) {
      mock.mockReset();
    }
    vi.resetModules();
  });

  it("handleGenerationFailure returns the seat and flips status inside one transaction", async () => {
    const { handleGenerationFailure } = await import("@/lib/refund");

    await handleGenerationFailure("pay_seat");

    expect(mocks.transaction).toHaveBeenCalledTimes(1);
    expect(mocks.txPaymentUpdateMany).toHaveBeenCalledWith({
      where: { id: "pay_seat", status: "paid_generation_failed" },
      data: { status: "refunded", refundReviewStatus: "resolved" },
    });
    expect(mocks.txShelfPackUpdateMany).toHaveBeenCalledWith({
      where: { id: "pack_1", seatsUsed: { gt: 0 } },
      data: { seatsUsed: { decrement: 1 } },
    });
    expect(mocks.refundsCreate).not.toHaveBeenCalled();
  });

  it("handleGenerationFailure leaves the payment recoverable when the transaction fails", async () => {
    mocks.transaction.mockRejectedValue(new Error("db down"));
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const { handleGenerationFailure } = await import("@/lib/refund");

    await expect(handleGenerationFailure("pay_seat")).resolves.toBeUndefined();

    expect(mocks.paymentUpdate).not.toHaveBeenCalled();
    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining("[ALERT][refund_failed]"),
      expect.anything()
    );
    errorSpy.mockRestore();
  });

  it("retryRefundForFailedPayment recovers a stuck seat payment as 'refunded'", async () => {
    const { retryRefundForFailedPayment } = await import("@/lib/refund");

    const outcome = await retryRefundForFailedPayment("pay_seat");

    expect(outcome).toBe("refunded");
    expect(mocks.txShelfPackUpdateMany).toHaveBeenCalledTimes(1);
    expect(mocks.refundsCreate).not.toHaveBeenCalled();
  });

  it("retryRefundForFailedPayment returns 'skipped' when a concurrent resolver already claimed it", async () => {
    mocks.txPaymentUpdateMany.mockResolvedValue({ count: 0 });
    const { retryRefundForFailedPayment } = await import("@/lib/refund");

    const outcome = await retryRefundForFailedPayment("pay_seat");

    expect(outcome).toBe("skipped");
    expect(mocks.txShelfPackUpdateMany).not.toHaveBeenCalled();
  });

  it("retryRefundForFailedPayment returns 'still_failed' when the transaction fails", async () => {
    mocks.transaction.mockRejectedValue(new Error("db down"));
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const { retryRefundForFailedPayment } = await import("@/lib/refund");

    const outcome = await retryRefundForFailedPayment("pay_seat");

    expect(outcome).toBe("still_failed");
    errorSpy.mockRestore();
  });
});
