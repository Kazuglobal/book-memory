import { afterEach, describe, expect, it, vi } from "vitest";

// Review 2026-09-02, F-2: the daily Gemini budget must surface as a clear
// 503 message, and purchases must be refused *before* payment when the budget
// cannot finish a book.

describe("hasGeminiQuotaForBook", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("always allows when metering is disabled", async () => {
    const { hasGeminiQuotaForBook } = await import("@/lib/geminiQuota");
    await expect(hasGeminiQuotaForBook(30)).resolves.toBe(true);
  });

  it("refuses a book that would not fit into today's remaining budget", async () => {
    vi.stubEnv("GEMINI_DAILY_CALL_LIMIT", "20");
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { consumeGeminiQuota, hasGeminiQuotaForBook, resetGeminiQuotaForTests } =
      await import("@/lib/geminiQuota");
    resetGeminiQuotaForTests();

    // 6 pages + 6 overhead = 12 calls needed.
    await expect(hasGeminiQuotaForBook(6)).resolves.toBe(true);
    for (let i = 0; i < 9; i += 1) await consumeGeminiQuota();
    await expect(hasGeminiQuotaForBook(6)).resolves.toBe(false);
    await expect(hasGeminiQuotaForBook(2)).resolves.toBe(true);
  });
});

describe("internalServerError maps the quota error to 503", () => {
  afterEach(() => {
    vi.resetModules();
  });

  it("returns a localized 503 with Retry-After", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { internalServerError } = await import("@/lib/apiSecurity");
    const { GeminiQuotaExceededError } = await import("@/lib/geminiQuota");

    const ja = internalServerError(new GeminiQuotaExceededError(), "test", "ja");
    expect(ja.status).toBe(503);
    expect(ja.headers.get("Retry-After")).toBe("3600");
    expect((await ja.json()).error).toContain("本日のAI利用上限");

    const en = internalServerError(new GeminiQuotaExceededError(), "test", "en");
    expect((await en.json()).error).toContain("today's AI usage limit");
  });

  it("keeps other errors as a generic 500", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { internalServerError } = await import("@/lib/apiSecurity");
    const response = internalServerError(new Error("boom"), "test", "ja");
    expect(response.status).toBe(500);
  });
});
