import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  paymentFindUnique: vi.fn(),
  paymentCount: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    payment: {
      findUnique: mocks.paymentFindUnique,
      count: mocks.paymentCount,
    },
  },
}));

describe("isPartialRefundWithinLimit", () => {
  beforeEach(() => {
    mocks.paymentFindUnique.mockResolvedValue({ email: "reader@example.com", shelfPackId: null });
    mocks.paymentCount.mockResolvedValue(0);
  });

  afterEach(() => {
    vi.clearAllMocks();
    vi.restoreAllMocks();
    vi.resetModules();
  });

  it("allows the first partial refunds and counts only the payer's recent ones", async () => {
    mocks.paymentCount.mockResolvedValue(2);
    const { isPartialRefundWithinLimit } = await import("@/lib/partialRefundPolicy");

    await expect(isPartialRefundWithinLimit("pay_1")).resolves.toBe(true);

    expect(mocks.paymentCount).toHaveBeenCalledWith({
      where: {
        id: { not: "pay_1" },
        status: { in: ["refunded", "paid_generation_failed"] },
        createdAt: { gte: expect.any(Date) },
        book: { is: { status: "partial" } },
        email: "reader@example.com",
        shelfPackId: null,
      },
    });
  });

  it("holds the refund for review once the payer reaches the limit", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.paymentCount.mockResolvedValue(3);
    const { isPartialRefundWithinLimit } = await import("@/lib/partialRefundPolicy");

    await expect(isPartialRefundWithinLimit("pay_4")).resolves.toBe(false);

    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining("[ALERT][partial_refund_limit] paymentId=pay_4")
    );
    // The alert names ids only, never the email address.
    expect(errorSpy.mock.calls[0]?.[0]).not.toContain("reader@example.com");
  });

  it("scopes shelf-pack seats by pack (organizer email is shared) with a higher limit", async () => {
    mocks.paymentFindUnique.mockResolvedValue({ email: "organizer@example.com", shelfPackId: "pack_1" });
    mocks.paymentCount.mockResolvedValue(9);
    const { isPartialRefundWithinLimit } = await import("@/lib/partialRefundPolicy");

    await expect(isPartialRefundWithinLimit("pay_seat")).resolves.toBe(true);
    expect(mocks.paymentCount).toHaveBeenCalledWith({
      where: expect.objectContaining({ shelfPackId: "pack_1" }),
    });
    expect(mocks.paymentCount.mock.calls[0]?.[0].where).not.toHaveProperty("email");

    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.paymentCount.mockResolvedValue(10);
    await expect(isPartialRefundWithinLimit("pay_seat")).resolves.toBe(false);
  });

  it("does not block a payment it cannot find", async () => {
    mocks.paymentFindUnique.mockResolvedValue(null);
    const { isPartialRefundWithinLimit } = await import("@/lib/partialRefundPolicy");

    await expect(isPartialRefundWithinLimit("missing")).resolves.toBe(true);
    expect(mocks.paymentCount).not.toHaveBeenCalled();
  });
});
