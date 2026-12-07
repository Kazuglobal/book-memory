import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  first: vi.fn(),
  run: vi.fn(),
  bind: vi.fn(),
  prepare: vi.fn(),
}));

vi.mock("@/lib/cloudflare", () => ({
  getD1: () => ({ prepare: mocks.prepare }),
}));

describe("Cloudflare Gemini daily quota", () => {
  beforeEach(() => {
    vi.stubEnv("DEPLOYMENT_PLATFORM", "cloudflare");
    vi.stubEnv("DEPLOYMENT_TIER", "staging");
    vi.stubEnv("GEMINI_DAILY_CALL_LIMIT", "2");
    mocks.first.mockReset();
    mocks.run.mockReset().mockResolvedValue(undefined);
    mocks.bind.mockReset().mockReturnValue({ first: mocks.first, run: mocks.run });
    mocks.prepare.mockReset().mockReturnValue({ bind: mocks.bind });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("uses one atomic D1 upsert and rejects when no row is returned", async () => {
    mocks.first.mockResolvedValueOnce({ used: 2 }).mockResolvedValueOnce(null);
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { consumeGeminiQuota, GeminiQuotaExceededError, resetGeminiQuotaForTests } =
      await import("@/lib/geminiQuota");
    resetGeminiQuotaForTests();

    await expect(consumeGeminiQuota()).resolves.toBeUndefined();
    await expect(consumeGeminiQuota()).rejects.toBeInstanceOf(GeminiQuotaExceededError);
    expect(mocks.prepare).toHaveBeenCalledWith(expect.stringContaining("ON CONFLICT"));
    expect(mocks.bind).toHaveBeenCalledWith(expect.any(Number), expect.any(String), 2);
    consoleError.mockRestore();
  });

  it("fails closed when D1 quota verification errors", async () => {
    mocks.first.mockRejectedValue(new Error("D1 unavailable"));
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { consumeGeminiQuota } = await import("@/lib/geminiQuota");

    await expect(consumeGeminiQuota()).rejects.toThrow("quota could not be verified");
    consoleError.mockRestore();
  });

  it("uses independent daily counters for interview questions and other Gemini calls", async () => {
    vi.stubEnv("GEMINI_INTERVIEW_DAILY_CALL_LIMIT", "1");
    mocks.first.mockResolvedValueOnce(null).mockResolvedValueOnce({ used: 1 });
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { consumeGeminiQuota, GeminiQuotaExceededError } = await import("@/lib/geminiQuota");

    await expect(consumeGeminiQuota("interview")).rejects.toBeInstanceOf(GeminiQuotaExceededError);
    await expect(consumeGeminiQuota()).resolves.toBeUndefined();

    expect(mocks.prepare).toHaveBeenNthCalledWith(1, expect.stringContaining('"GeminiInterviewDailyQuota"'));
    expect(mocks.bind).toHaveBeenNthCalledWith(1, expect.any(Number), expect.any(String), 1);
    expect(mocks.prepare).toHaveBeenNthCalledWith(2, expect.stringContaining('"GeminiDailyQuota"'));
    expect(mocks.bind).toHaveBeenNthCalledWith(2, expect.any(Number), expect.any(String), 2);
  });

  it("rolls a free book reservation back to its original D1 day exactly once", async () => {
    const dayMs = 24 * 60 * 60 * 1000;
    const originalDay = Math.floor(Date.UTC(2026, 11, 3) / dayMs);
    const clock = vi.spyOn(Date, "now").mockReturnValue((originalDay + 1) * dayMs - 1);
    mocks.first.mockResolvedValue({ used: 1 });
    const { reserveFreeBookDailyQuota } = await import("@/lib/geminiQuota");

    const release = await reserveFreeBookDailyQuota();
    clock.mockReturnValue((originalDay + 1) * dayMs);
    await Promise.all([release(), release()]);

    expect(mocks.prepare).toHaveBeenNthCalledWith(2, expect.stringContaining('UPDATE "FreeBookDailyQuota"'));
    expect(mocks.bind).toHaveBeenNthCalledWith(2, expect.any(String), originalDay);
    expect(mocks.run).toHaveBeenCalledOnce();
  });
});
