import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  paymentUpdateMany: vi.fn(),
  paymentFindUnique: vi.fn(),
  paymentUpdate: vi.fn(),
  refundsCreate: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    payment: {
      updateMany: mocks.paymentUpdateMany,
      findUnique: mocks.paymentFindUnique,
      update: mocks.paymentUpdate,
    },
  },
}));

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
      data: { status: "refunded" },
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
      data: { status: "refunded" },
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
