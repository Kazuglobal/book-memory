import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  bookUpdateMany: vi.fn(),
  paymentFindUnique: vi.fn(),
  handleGenerationFailure: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    book: {
      updateMany: mocks.bookUpdateMany,
    },
    payment: {
      findUnique: mocks.paymentFindUnique,
    },
  },
}));

vi.mock("@/lib/refund", () => ({
  handleGenerationFailure: mocks.handleGenerationFailure,
}));

const TWENTY_MINUTES_AGO = new Date(Date.now() - 20 * 60 * 1000);
const ONE_MINUTE_AGO = new Date(Date.now() - 60 * 1000);

describe("failStaleGenerationIfNeeded", () => {
  beforeEach(() => {
    mocks.bookUpdateMany.mockResolvedValue({ count: 1 });
    mocks.paymentFindUnique.mockResolvedValue({ id: "pay_1" });
    mocks.handleGenerationFailure.mockResolvedValue(undefined);
  });

  afterEach(() => {
    for (const mock of Object.values(mocks)) {
      mock.mockReset();
    }
    vi.resetModules();
  });

  it("ignores books that are not generating", async () => {
    const { failStaleGenerationIfNeeded } = await import("@/lib/staleGeneration");

    await expect(
      failStaleGenerationIfNeeded({
        id: "book_done",
        status: "completed",
        createdAt: TWENTY_MINUTES_AGO,
      })
    ).resolves.toBe(false);

    expect(mocks.bookUpdateMany).not.toHaveBeenCalled();
    expect(mocks.handleGenerationFailure).not.toHaveBeenCalled();
  });

  it("leaves recently-started generations alone", async () => {
    const { failStaleGenerationIfNeeded } = await import("@/lib/staleGeneration");

    await expect(
      failStaleGenerationIfNeeded({
        id: "book_fresh",
        status: "generating",
        createdAt: ONE_MINUTE_AGO,
      })
    ).resolves.toBe(false);

    expect(mocks.bookUpdateMany).not.toHaveBeenCalled();
    expect(mocks.handleGenerationFailure).not.toHaveBeenCalled();
  });

  it("claims a book stuck generating past the threshold and triggers refund", async () => {
    const { failStaleGenerationIfNeeded } = await import("@/lib/staleGeneration");

    await expect(
      failStaleGenerationIfNeeded({
        id: "book_stuck",
        status: "generating",
        createdAt: TWENTY_MINUTES_AGO,
      })
    ).resolves.toBe(true);

    expect(mocks.bookUpdateMany).toHaveBeenCalledWith({
      where: { id: "book_stuck", status: "generating" },
      data: { status: "failed" },
    });
    expect(mocks.paymentFindUnique).toHaveBeenCalledWith({
      where: { bookId: "book_stuck" },
      select: { id: true },
    });
    expect(mocks.handleGenerationFailure).toHaveBeenCalledWith("pay_1");
  });

  it("does not refund again when another caller already claimed the book", async () => {
    mocks.bookUpdateMany.mockResolvedValue({ count: 0 });
    const { failStaleGenerationIfNeeded } = await import("@/lib/staleGeneration");

    await expect(
      failStaleGenerationIfNeeded({
        id: "book_raced",
        status: "generating",
        createdAt: TWENTY_MINUTES_AGO,
      })
    ).resolves.toBe(false);

    expect(mocks.paymentFindUnique).not.toHaveBeenCalled();
    expect(mocks.handleGenerationFailure).not.toHaveBeenCalled();
  });

  it("still marks the book failed when no payment record is found", async () => {
    mocks.paymentFindUnique.mockResolvedValue(null);
    const { failStaleGenerationIfNeeded } = await import("@/lib/staleGeneration");

    await expect(
      failStaleGenerationIfNeeded({
        id: "book_orphan",
        status: "generating",
        createdAt: TWENTY_MINUTES_AGO,
      })
    ).resolves.toBe(true);

    expect(mocks.bookUpdateMany).toHaveBeenCalled();
    expect(mocks.handleGenerationFailure).not.toHaveBeenCalled();
  });
});
