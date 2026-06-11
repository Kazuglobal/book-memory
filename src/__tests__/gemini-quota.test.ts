import { afterEach, describe, expect, it, vi } from "vitest";

describe("Gemini daily quota guard (audit M-8)", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it("is disabled when GEMINI_DAILY_CALL_LIMIT is unset", async () => {
    const { consumeGeminiQuota } = await import("@/lib/geminiQuota");

    for (let i = 0; i < 50; i += 1) {
      await expect(consumeGeminiQuota()).resolves.toBeUndefined();
    }
  });

  it("allows calls up to the limit and then throws", async () => {
    vi.stubEnv("GEMINI_DAILY_CALL_LIMIT", "3");
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);

    const { consumeGeminiQuota, GeminiQuotaExceededError, resetGeminiQuotaForTests } =
      await import("@/lib/geminiQuota");
    resetGeminiQuotaForTests();

    await expect(consumeGeminiQuota()).resolves.toBeUndefined();
    await expect(consumeGeminiQuota()).resolves.toBeUndefined();
    await expect(consumeGeminiQuota()).resolves.toBeUndefined();
    await expect(consumeGeminiQuota()).rejects.toBeInstanceOf(GeminiQuotaExceededError);

    const alerts = consoleError.mock.calls.filter(([message]) =>
      String(message).includes("[ALERT][gemini_quota_exceeded]")
    );
    expect(alerts).toHaveLength(1);

    // The alert fires once per day even when more calls are rejected.
    await expect(consumeGeminiQuota()).rejects.toBeInstanceOf(GeminiQuotaExceededError);
    expect(
      consoleError.mock.calls.filter(([message]) =>
        String(message).includes("[ALERT][gemini_quota_exceeded]")
      )
    ).toHaveLength(1);

    consoleError.mockRestore();
  });

  it("ignores invalid limit values", async () => {
    vi.stubEnv("GEMINI_DAILY_CALL_LIMIT", "not-a-number");
    const { consumeGeminiQuota, resetGeminiQuotaForTests } = await import(
      "@/lib/geminiQuota"
    );
    resetGeminiQuotaForTests();

    await expect(consumeGeminiQuota()).resolves.toBeUndefined();
  });

  it("uses the shared store counter when configured", async () => {
    vi.stubEnv("GEMINI_DAILY_CALL_LIMIT", "10");
    vi.stubEnv("KV_REST_API_URL", "https://kv.example.com");
    vi.stubEnv("KV_REST_API_TOKEN", "kv-token");

    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => [{ result: 11 }, { result: 1 }],
    }));
    vi.stubGlobal("fetch", fetchMock);
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);

    const { consumeGeminiQuota, GeminiQuotaExceededError, resetGeminiQuotaForTests } =
      await import("@/lib/geminiQuota");
    resetGeminiQuotaForTests();

    await expect(consumeGeminiQuota()).rejects.toBeInstanceOf(GeminiQuotaExceededError);
    expect(fetchMock).toHaveBeenCalledWith(
      "https://kv.example.com/pipeline",
      expect.objectContaining({ method: "POST" })
    );
    consoleError.mockRestore();
  });

  it("fails open when the shared store errors", async () => {
    vi.stubEnv("GEMINI_DAILY_CALL_LIMIT", "1");
    vi.stubEnv("KV_REST_API_URL", "https://kv.example.com");
    vi.stubEnv("KV_REST_API_TOKEN", "kv-token");

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: false, status: 500, json: async () => [] }))
    );
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);

    const { consumeGeminiQuota, resetGeminiQuotaForTests } = await import(
      "@/lib/geminiQuota"
    );
    resetGeminiQuotaForTests();

    await expect(consumeGeminiQuota()).resolves.toBeUndefined();
    expect(
      consoleError.mock.calls.some(([message]) =>
        String(message).includes("[geminiQuota]")
      )
    ).toBe(true);
    consoleError.mockRestore();
  });
});
