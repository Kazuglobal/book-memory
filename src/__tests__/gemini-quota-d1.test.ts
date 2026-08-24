import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  first: vi.fn(),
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
    mocks.bind.mockReset().mockReturnValue({ first: mocks.first });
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
});
