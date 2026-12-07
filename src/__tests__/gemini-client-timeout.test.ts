import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  generateContent: vi.fn(),
}));

class FakeGoogleGenAI {
  models = { generateContent: mocks.generateContent };
}

vi.mock("@google/genai", () => ({
  GoogleGenAI: FakeGoogleGenAI,
}));

type CapturedRequest = { config?: { abortSignal?: AbortSignal } };

describe("Gemini text request timeouts", () => {
  afterEach(() => {
    vi.clearAllMocks();
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("bounds generateText requests with an abort signal so a hung call eventually fails", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test-key");
    mocks.generateContent.mockResolvedValue({
      candidates: [{ content: { parts: [{ text: "hello" }] } }],
    });

    const { generateText, TEXT_GENERATION_TIMEOUT_MS } = await import("@/lib/geminiClient");
    await generateText("prompt");

    const [request] = mocks.generateContent.mock.calls[0] as [CapturedRequest];
    expect(request.config?.abortSignal).toBeInstanceOf(AbortSignal);
    expect(request.config?.abortSignal?.aborted).toBe(false);
    expect(TEXT_GENERATION_TIMEOUT_MS).toBeGreaterThanOrEqual(30_000);
    expect(TEXT_GENERATION_TIMEOUT_MS).toBeLessThanOrEqual(300_000);
  });

  it("bounds generateTextWithJson requests with an abort signal so a hung call eventually fails", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test-key");
    mocks.generateContent.mockResolvedValue({
      candidates: [{ content: { parts: [{ text: "{}" }] } }],
    });

    const { generateTextWithJson, TEXT_GENERATION_TIMEOUT_MS } = await import("@/lib/geminiClient");
    await generateTextWithJson("prompt");

    const [request] = mocks.generateContent.mock.calls[0] as [CapturedRequest];
    expect(request.config?.abortSignal).toBeInstanceOf(AbortSignal);
    expect(request.config?.abortSignal?.aborted).toBe(false);
    expect(TEXT_GENERATION_TIMEOUT_MS).toBeGreaterThanOrEqual(30_000);
    expect(TEXT_GENERATION_TIMEOUT_MS).toBeLessThanOrEqual(300_000);
  });

  it("retries once after a timeout abort, then succeeds with a fresh signal", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test-key");
    mocks.generateContent
      .mockRejectedValueOnce(new DOMException("This operation was aborted", "AbortError"))
      .mockResolvedValueOnce({
        candidates: [{ content: { parts: [{ text: "hello" }] } }],
      });

    const { generateText } = await import("@/lib/geminiClient");
    await expect(generateText("prompt")).resolves.toBe("hello");

    expect(mocks.generateContent).toHaveBeenCalledTimes(2);
    const calls = mocks.generateContent.mock.calls as [CapturedRequest][];
    // Each attempt must get its own (un-fired) abort signal.
    expect(calls[0][0].config?.abortSignal).not.toBe(calls[1][0].config?.abortSignal);
    expect(calls[1][0].config?.abortSignal?.aborted).toBe(false);
  });

  it("retries generateTextWithJson once after a timeout abort, then succeeds", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test-key");
    mocks.generateContent
      .mockRejectedValueOnce(new DOMException("The operation timed out", "TimeoutError"))
      .mockResolvedValueOnce({
        candidates: [{ content: { parts: [{ text: '{"ok":true}' }] } }],
      });

    const { generateTextWithJson } = await import("@/lib/geminiClient");
    await expect(generateTextWithJson("prompt")).resolves.toEqual({ ok: true });

    expect(mocks.generateContent).toHaveBeenCalledTimes(2);
  });

  it("rejects after exhausting timeout retries, instead of hanging or looping forever", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test-key");
    mocks.generateContent.mockRejectedValue(
      new DOMException("This operation was aborted", "AbortError")
    );

    const { generateText } = await import("@/lib/geminiClient");
    await expect(generateText("prompt")).rejects.toThrow("aborted");

    // Initial attempt + exactly one retry — no infinite retry loop.
    expect(mocks.generateContent).toHaveBeenCalledTimes(2);
  });

  it("does not retry non-timeout errors", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test-key");
    mocks.generateContent.mockRejectedValue(new Error("invalid api key"));

    const { generateText } = await import("@/lib/geminiClient");
    await expect(generateText("prompt")).rejects.toThrow("invalid api key");

    expect(mocks.generateContent).toHaveBeenCalledTimes(1);
  });

  it("counts interview retries separately and uses fixed questions at the interview limit", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("GEMINI_API_KEY", "test-key");
    vi.stubEnv("GEMINI_DAILY_CALL_LIMIT", "1");
    vi.stubEnv("GEMINI_INTERVIEW_DAILY_CALL_LIMIT", "1");
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    mocks.generateContent
      .mockRejectedValueOnce(new DOMException("The operation timed out", "TimeoutError"))
      .mockResolvedValueOnce({ candidates: [{ content: { parts: [{ text: "book content" }] } }] });

    const { generateFirstQuestion, generateNextQuestion } = await import("@/lib/geminiText");
    const { generateText } = await import("@/lib/geminiClient");

    await expect(generateFirstQuestion("en")).resolves.toBe(
      "Long time no see! What do you spend most of your time on these days?"
    );
    await expect(generateNextQuestion([], "en")).resolves.toBe(
      "What recent moment from your daily life has stuck with you?"
    );
    expect(mocks.generateContent).toHaveBeenCalledTimes(1);
    await expect(generateText("book prompt")).resolves.toBe("book content");
    expect(mocks.generateContent).toHaveBeenCalledTimes(2);
  });
});
