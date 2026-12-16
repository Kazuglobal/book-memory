import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  book: { groupBy: vi.fn(), count: vi.fn() },
  aiApiDailyUsage: { findFirst: vi.fn(), groupBy: vi.fn() },
  $executeRaw: vi.fn(),
}));
vi.mock("../lib/prisma", () => ({ prisma: db }));

import { getAdminUsageMetrics } from "../lib/adminUsageMetrics";
import { jstDay, trackGeminiAttempt } from "../lib/aiUsage";

const now = new Date("2026-12-16T17:00:00.000Z");

beforeEach(() => {
  vi.resetAllMocks();
  db.book.groupBy.mockResolvedValue([]);
  db.book.count.mockResolvedValue(0);
  db.aiApiDailyUsage.findFirst.mockResolvedValue(null);
  db.aiApiDailyUsage.groupBy.mockResolvedValue([]);
  db.$executeRaw.mockResolvedValue(1);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("admin usage metrics", () => {
  it("uses JST calendar dates and counts all current book statuses/versions separately", async () => {
    db.book.groupBy.mockResolvedValue([
      { status: "completed", _count: { _all: 20 } },
      { status: "partial", _count: { _all: 1 } },
      { status: "failed", _count: { _all: 3 } },
      { status: "new-status", _count: { _all: 2 } },
    ]);
    db.book.count.mockResolvedValue(7);
    db.aiApiDailyUsage.findFirst.mockResolvedValue({ firstObservedAt: now.toISOString() });
    db.aiApiDailyUsage.groupBy.mockResolvedValue([
      { provider: "gemini", model: "text-model", operation: "text", _sum: { succeeded: 4, failed: 3 } },
      { provider: "gemini", model: "image-model", operation: "image_generation", _sum: { succeeded: 8, failed: 1 } },
    ]);

    const metrics = await getAdminUsageMetrics(7, now);
    expect(metrics.periodStartAt).toBe("2026-12-10T15:00:00.000Z");
    expect(metrics.asOf).toBe(now.toISOString());
    expect(db.book.groupBy).toHaveBeenCalledWith({ by: ["status"], _count: { _all: true } });
    expect(db.book.count).toHaveBeenCalledWith({
      where: { createdAt: { gte: new Date(metrics.periodStartAt), lte: now } },
    });
    expect(db.aiApiDailyUsage.groupBy).toHaveBeenCalledWith(expect.objectContaining({
      where: { day: { gte: "2026-12-11", lte: "2026-12-17" } },
    }));
    expect(metrics.books).toEqual({
      total: 26, completed: 20, partial: 1, generating: 0, failed: 3, other: 2, createdInPeriod: 7,
    });
    expect(metrics.ai).toMatchObject({
      available: true, startedAt: now.toISOString(), requests: 16, succeeded: 12, failed: 4,
      byOperation: [{ operation: "image_generation", requests: 9 }, { operation: "text", requests: 7 }],
    });
  });

  it("distinguishes no tracked history from unavailable telemetry", async () => {
    const empty = await getAdminUsageMetrics(30, now);
    expect(empty.ai).toMatchObject({ available: true, startedAt: null, requests: 0 });

    db.aiApiDailyUsage.findFirst.mockRejectedValue(new Error("table unavailable"));
    const unavailable = await getAdminUsageMetrics(30, now);
    expect(unavailable.ai).toMatchObject({ available: false, startedAt: null, requests: 0 });
    expect(unavailable.books.total).toBe(0);
  });

  it("rolls the day at Japanese midnight", () => {
    expect(jstDay(new Date("2026-12-16T14:59:59.999Z"))).toBe("2026-12-16");
    expect(jstDay(new Date("2026-12-16T15:00:00.000Z"))).toBe("2026-12-17");
  });
});

describe("Gemini SDK telemetry", () => {
  it("records one successful and one rejected SDK attempt without persisting either payload", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(now);
    const providerError = new Error("private provider details");
    const privateOutput = { text: "private output" };

    await expect(trackGeminiAttempt("text", "gemini-text", async () => privateOutput)).resolves.toBe(privateOutput);
    await expect(trackGeminiAttempt("image_review", "gemini-text", async () => {
      throw providerError;
    })).rejects.toBe(providerError);

    expect(db.$executeRaw).toHaveBeenCalledTimes(2);
    expect(db.$executeRaw.mock.calls.map((args) => args.slice(1))).toEqual([
      ["2026-12-17", "gemini-text", "text", 1, 0, now.toISOString()],
      ["2026-12-17", "gemini-text", "image_review", 0, 1, now.toISOString()],
    ]);
    expect(db.$executeRaw.mock.calls[0][0].join("")).toContain("ON CONFLICT");
  });

  it("does not replace SDK output if telemetry storage fails", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    db.$executeRaw.mockRejectedValue(new Error("DB secret error details"));

    await expect(trackGeminiAttempt("image_generation", "gemini-image", async () => "ok")).resolves.toBe("ok");
    expect(console.warn).toHaveBeenCalledWith(expect.stringContaining("rollup unavailable"));
    expect(console.warn).not.toHaveBeenCalledWith(expect.stringContaining("DB secret"));
  });
});
