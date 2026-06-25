import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  paymentUpdateMany: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    payment: {
      updateMany: mocks.paymentUpdateMany,
    },
  },
}));

describe("payment integrity alert + reconciliation", () => {
  beforeEach(() => {
    mocks.paymentUpdateMany.mockResolvedValue({ count: 1 });
  });

  afterEach(() => {
    mocks.paymentUpdateMany.mockReset();
    vi.resetModules();
    vi.restoreAllMocks();
  });

  it("alertPaymentIntegrityMismatch emits a greppable structured line", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { alertPaymentIntegrityMismatch } = await import("@/lib/paymentIntegrity");

    alertPaymentIntegrityMismatch({
      paymentId: "pay_1",
      reason: "amount",
      source: "webhook",
    });

    expect(consoleError).toHaveBeenCalledTimes(1);
    const line = consoleError.mock.calls[0][0] as string;
    expect(line).toContain("[ALERT][payment_integrity_mismatch]");
    expect(line).toContain("paymentId=pay_1");
    expect(line).toContain("reason=amount");
    expect(line).toContain("source=webhook");
  });

  it("does not transition a pending mismatch while the webhook grace window is open", async () => {
    const { resolveStalePendingIntegrityMismatch } = await import(
      "@/lib/paymentIntegrity"
    );

    const transitioned = await resolveStalePendingIntegrityMismatch({
      paymentId: "pay_1",
      createdAt: new Date(Date.now() - 60 * 1000),
      reason: "amount",
    });

    expect(transitioned).toBe(false);
    expect(mocks.paymentUpdateMany).not.toHaveBeenCalled();
  });

  it("force-resolves a stuck pending mismatch to terminal status after the grace window and alerts", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { resolveStalePendingIntegrityMismatch } = await import(
      "@/lib/paymentIntegrity"
    );

    const transitioned = await resolveStalePendingIntegrityMismatch({
      paymentId: "pay_1",
      createdAt: new Date(Date.now() - 30 * 60 * 1000),
      reason: "amount",
    });

    expect(transitioned).toBe(true);
    expect(mocks.paymentUpdateMany).toHaveBeenCalledWith({
      where: { id: "pay_1", status: "pending" },
      data: { status: "paid_integrity_mismatch" },
    });
    expect(
      consoleError.mock.calls.some((call) =>
        String(call[0]).includes("[ALERT][payment_integrity_mismatch]")
      )
    ).toBe(true);
  });

  it("does not alert when another path already claimed the pending payment", async () => {
    mocks.paymentUpdateMany.mockResolvedValue({ count: 0 });
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { resolveStalePendingIntegrityMismatch } = await import(
      "@/lib/paymentIntegrity"
    );

    const transitioned = await resolveStalePendingIntegrityMismatch({
      paymentId: "pay_1",
      createdAt: new Date(Date.now() - 30 * 60 * 1000),
      reason: "amount",
    });

    expect(transitioned).toBe(false);
    expect(
      consoleError.mock.calls.some((call) =>
        String(call[0]).includes("[ALERT][payment_integrity_mismatch]")
      )
    ).toBe(false);
  });
});
