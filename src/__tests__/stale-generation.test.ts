import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  bookUpdateMany: vi.fn(),
  paymentFindUnique: vi.fn(),
  handleGenerationFailure: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    book: { updateMany: mocks.bookUpdateMany },
    payment: { findUnique: mocks.paymentFindUnique },
  },
}));

vi.mock("@/lib/refund", () => ({
  handleGenerationFailure: mocks.handleGenerationFailure,
}));

const HEARTBEAT = new Date(Date.now() - 20 * 60 * 1000);
const REQUEUED = new Date(Date.now() - 10 * 60 * 1000);
const STALLED_BOOK = {
  id: "book_stuck",
  status: "generating",
  createdAt: new Date(Date.now() - 30 * 60 * 1000),
  generationHeartbeatAt: HEARTBEAT,
  generationRequeuedAt: REQUEUED,
};

describe("failStalledGeneration", () => {
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    mocks.bookUpdateMany.mockResolvedValue({ count: 1 });
    mocks.paymentFindUnique.mockResolvedValue({ id: "pay_1" });
    mocks.handleGenerationFailure.mockResolvedValue(undefined);
  });

  afterEach(() => {
    for (const mock of Object.values(mocks)) mock.mockReset();
    vi.resetModules();
  });

  it("ignores books that are not generating", async () => {
    const { failStalledGeneration } = await import("@/lib/staleGeneration");
    await expect(
      failStalledGeneration({ ...STALLED_BOOK, status: "completed" })
    ).resolves.toBe(false);
    expect(mocks.bookUpdateMany).not.toHaveBeenCalled();
  });

  it("claims with a compare-and-set on the liveness columns, then refunds", async () => {
    const { failStalledGeneration } = await import("@/lib/staleGeneration");
    await expect(failStalledGeneration(STALLED_BOOK)).resolves.toBe(true);

    expect(mocks.bookUpdateMany).toHaveBeenCalledWith({
      where: {
        id: "book_stuck",
        status: "generating",
        generationHeartbeatAt: HEARTBEAT,
        generationRequeuedAt: REQUEUED,
      },
      data: { status: "failed" },
    });
    expect(mocks.handleGenerationFailure).toHaveBeenCalledWith("pay_1");
  });

  it("matches NULL liveness columns for never-processed books", async () => {
    const { failStalledGeneration } = await import("@/lib/staleGeneration");
    await failStalledGeneration({
      ...STALLED_BOOK,
      generationHeartbeatAt: null,
      generationRequeuedAt: null,
    });
    expect(mocks.bookUpdateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          generationHeartbeatAt: null,
          generationRequeuedAt: null,
        }),
      })
    );
  });

  it("does not refund when a heartbeat or another caller won the race", async () => {
    mocks.bookUpdateMany.mockResolvedValue({ count: 0 });
    const { failStalledGeneration } = await import("@/lib/staleGeneration");
    await expect(failStalledGeneration(STALLED_BOOK)).resolves.toBe(false);
    expect(mocks.paymentFindUnique).not.toHaveBeenCalled();
    expect(mocks.handleGenerationFailure).not.toHaveBeenCalled();
  });

  it("still marks the book failed when no payment record exists", async () => {
    mocks.paymentFindUnique.mockResolvedValue(null);
    const { failStalledGeneration } = await import("@/lib/staleGeneration");
    await expect(failStalledGeneration(STALLED_BOOK)).resolves.toBe(true);
    expect(mocks.handleGenerationFailure).not.toHaveBeenCalled();
  });
});
