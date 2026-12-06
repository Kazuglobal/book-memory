import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  paymentUpdateMany: vi.fn(),
  shelfPackUpdateMany: vi.fn(),
  recoveryTokenDeleteMany: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    payment: { updateMany: mocks.paymentUpdateMany },
    shelfPack: { updateMany: mocks.shelfPackUpdateMany },
    recoveryToken: { deleteMany: mocks.recoveryTokenDeleteMany },
  },
}));

describe("redactExpiredEmails (review 2026-09-02, P-1)", () => {
  afterEach(() => {
    for (const mock of Object.values(mocks)) mock.mockReset();
    vi.resetModules();
  });

  it("redacts payment and shelf-pack emails older than three years and clears expired checkout claim tokens", async () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => undefined);
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    mocks.paymentUpdateMany
      .mockResolvedValueOnce({ count: 2 })
      .mockResolvedValueOnce({ count: 3 });
    mocks.shelfPackUpdateMany.mockResolvedValue({ count: 1 });
    mocks.recoveryTokenDeleteMany.mockResolvedValue({ count: 4 });
    const { redactExpiredEmails, REDACTED_EMAIL } = await import("@/lib/emailRetention");

    const now = Date.UTC(2029, 0, 1);
    const result = await redactExpiredEmails(now);

    const cutoff = new Date(now - 1095 * 24 * 60 * 60 * 1000);
    const expected = {
      where: { createdAt: { lt: cutoff }, email: { not: REDACTED_EMAIL } },
      data: { email: REDACTED_EMAIL },
    };
    expect(mocks.paymentUpdateMany).toHaveBeenNthCalledWith(1, expected);
    expect(mocks.paymentUpdateMany).toHaveBeenNthCalledWith(2, {
      where: {
        ownerClaimToken: { not: null },
        OR: [
          { book: { is: { createdAt: { lt: new Date(now - 6 * 60 * 60 * 1000) } } } },
          {
            bookId: null,
            status: {
              in: [
                "failed",
                "refunded",
                "paid_generation_failed",
                "paid_integrity_mismatch",
              ],
            },
          },
          {
            bookId: null,
            status: "paid",
            createdAt: { lt: new Date(now - 6 * 60 * 60 * 1000) },
          },
        ],
      },
      data: { ownerClaimToken: null },
    });
    expect(mocks.shelfPackUpdateMany).toHaveBeenCalledWith(expected);
    expect(mocks.recoveryTokenDeleteMany).toHaveBeenCalledWith({
      where: { expiresAt: { lt: new Date(now - 30 * 24 * 60 * 60 * 1000) } },
    });
    // Routine run: info level, never counted as an error in Workers Logs.
    expect(info).toHaveBeenCalledWith(expect.stringContaining("[EMAIL_RETENTION]"));
    expect(error).not.toHaveBeenCalled();
    expect(result).toEqual({
      cutoff: cutoff.toISOString(),
      payments: 2,
      shelfPacks: 1,
      recoveryTokens: 4,
      expiredClaimTokens: 3,
    });
  });
});
