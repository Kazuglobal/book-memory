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

  it("rejects once the request's abort signal fires, instead of hanging forever", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test-key");
    mocks.generateContent.mockImplementation(
      (request: CapturedRequest) =>
        new Promise((_resolve, reject) => {
          request.config?.abortSignal?.addEventListener("abort", () => {
            reject(new DOMException("The operation was aborted", "TimeoutError"));
          });
        })
    );

    const { generateText } = await import("@/lib/geminiClient");
    const pending = generateText("prompt");

    // generateText awaits the quota guard before calling Gemini, so wait for
    // the call to be issued instead of assuming it happens synchronously.
    await vi.waitFor(() => {
      expect(mocks.generateContent).toHaveBeenCalled();
    });

    const [request] = mocks.generateContent.mock.calls[0] as [CapturedRequest];
    request.config?.abortSignal?.dispatchEvent(new Event("abort"));

    await expect(pending).rejects.toThrow("The operation was aborted");
  });
});
