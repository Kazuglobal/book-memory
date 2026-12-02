import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  paymentFindMany: vi.fn(),
  paymentUpdateMany: vi.fn(),
  intentsRetrieve: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    payment: {
      findMany: mocks.paymentFindMany,
      updateMany: mocks.paymentUpdateMany,
    },
  },
}));

vi.mock("@/lib/stripe", () => ({
  getStripe: () => ({
    paymentIntents: { retrieve: mocks.intentsRetrieve },
  }),
}));

describe("runStripeReconciliation", () => {
  beforeEach(() => {
    mocks.paymentFindMany.mockResolvedValue([]);
    mocks.paymentUpdateMany.mockResolvedValue({ count: 1 });
    mocks.intentsRetrieve.mockResolvedValue({ latest_charge: { refunded: false } });
  });

  afterEach(() => {
    for (const mock of Object.values(mocks)) {
      mock.mockReset();
    }
    vi.resetModules();
  });

  it("only scans captured-money payments that have a payment intent", async () => {
    const { runStripeReconciliation } = await import("@/lib/stripeReconcile");

    await runStripeReconciliation();

    expect(mocks.paymentFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          stripePaymentIntent: { not: null },
          status: { in: ["paid", "paid_generation_failed", "paid_integrity_mismatch", "refunded"] },
        }),
      })
    );
  });

  it("self-heals to refunded when Stripe shows a full refund our DB missed", async () => {
    mocks.paymentFindMany.mockResolvedValue([
      { id: "p1", status: "paid_generation_failed", stripePaymentIntent: "pi_1" },
    ]);
    mocks.intentsRetrieve.mockResolvedValue({ latest_charge: { refunded: true } });

    const { runStripeReconciliation } = await import("@/lib/stripeReconcile");
    const result = await runStripeReconciliation();

    expect(mocks.paymentUpdateMany).toHaveBeenCalledWith({
      where: { id: "p1", status: "paid_generation_failed" },
      data: { status: "refunded", refundReviewStatus: "resolved" },
    });
    expect(result.healed).toBe(1);
    expect(result.mismatches).toBe(0);
  });

  it("alerts (no auto-fix) when DB says refunded but Stripe is not refunded", async () => {
    mocks.paymentFindMany.mockResolvedValue([
      { id: "p2", status: "refunded", stripePaymentIntent: "pi_2" },
    ]);
    mocks.intentsRetrieve.mockResolvedValue({ latest_charge: { refunded: false } });
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const { runStripeReconciliation } = await import("@/lib/stripeReconcile");
    const result = await runStripeReconciliation();

    expect(mocks.paymentUpdateMany).not.toHaveBeenCalled();
    expect(result.mismatches).toBe(1);
    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining("[ALERT][stripe_reconcile_mismatch]")
    );
    errorSpy.mockRestore();
  });

  it("does nothing when DB and Stripe agree", async () => {
    mocks.paymentFindMany.mockResolvedValue([
      { id: "p3", status: "refunded", stripePaymentIntent: "pi_3" },
    ]);
    mocks.intentsRetrieve.mockResolvedValue({ latest_charge: { refunded: true } });

    const { runStripeReconciliation } = await import("@/lib/stripeReconcile");
    const result = await runStripeReconciliation();

    expect(mocks.paymentUpdateMany).not.toHaveBeenCalled();
    expect(result).toMatchObject({ healed: 0, mismatches: 0, errors: 0 });
  });

  it("counts a Stripe lookup failure as an error and keeps going", async () => {
    mocks.paymentFindMany.mockResolvedValue([
      { id: "p4", status: "paid", stripePaymentIntent: "pi_4" },
      { id: "p5", status: "paid", stripePaymentIntent: "pi_5" },
    ]);
    mocks.intentsRetrieve
      .mockRejectedValueOnce(new Error("stripe down"))
      .mockResolvedValueOnce({ latest_charge: { refunded: false } });
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const { runStripeReconciliation } = await import("@/lib/stripeReconcile");
    const result = await runStripeReconciliation();

    expect(result.errors).toBe(1);
    expect(result.scanned).toBe(2);
    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining("[ALERT][stripe_reconcile_error]"),
      expect.anything()
    );
    errorSpy.mockRestore();
  });
});
