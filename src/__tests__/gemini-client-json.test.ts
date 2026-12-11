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

function textResponse(text: string) {
  return { candidates: [{ content: { parts: [{ text }] } }] };
}

describe("generateTextWithJson response parsing", () => {
  afterEach(() => {
    vi.clearAllMocks();
    vi.unstubAllEnvs();
    vi.useRealTimers();
    vi.resetModules();
  });

  it("parses JSON wrapped in a ```json code fence", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test-key");
    mocks.generateContent.mockResolvedValue(
      textResponse('```json\n{"title": "ok"}\n```')
    );

    const { generateTextWithJson } = await import("@/lib/geminiClient");

    await expect(generateTextWithJson("prompt")).resolves.toEqual({ title: "ok" });
  });

  it("parses JSON wrapped in a plain ``` code fence", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test-key");
    mocks.generateContent.mockResolvedValue(
      textResponse('```\n{"title": "ok"}\n```')
    );

    const { generateTextWithJson } = await import("@/lib/geminiClient");

    await expect(generateTextWithJson("prompt")).resolves.toEqual({ title: "ok" });
  });

  // 2026-09-30: measured locally — the model returned the complete book JSON
  // followed by one stray "}" ("Unexpected non-whitespace character after
  // JSON"). Each such response cost a ~5s retry, and three in a row failed and
  // refunded the whole book although the content was all there.
  it("accepts a complete JSON value followed by a stray closing brace without retrying", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test-key");
    mocks.generateContent.mockResolvedValue(
      textResponse('{\n  "title": "見えない魔法の庭",\n  "pages": [{ "text": "a" }]\n}\n}')
    );

    const { generateTextWithJson } = await import("@/lib/geminiClient");

    await expect(generateTextWithJson("prompt")).resolves.toEqual({
      title: "見えない魔法の庭",
      pages: [{ text: "a" }],
    });
    expect(mocks.generateContent).toHaveBeenCalledTimes(1);
  });

  it("is not confused by braces and escaped quotes inside strings", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test-key");
    mocks.generateContent.mockResolvedValue(
      textResponse('{"title": "a } b { c \\" }", "n": [1, 2]} trailing words')
    );

    const { generateTextWithJson } = await import("@/lib/geminiClient");

    await expect(generateTextWithJson("prompt")).resolves.toEqual({
      title: 'a } b { c " }',
      n: [1, 2],
    });
    expect(mocks.generateContent).toHaveBeenCalledTimes(1);
  });

  it("still retries a truncated response instead of guessing the missing part", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test-key");
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    mocks.generateContent
      .mockResolvedValueOnce(textResponse('{"title": "cut off", "pages": [{"text": "a"'))
      .mockResolvedValueOnce(textResponse('{"title": "whole"}'));

    const { generateTextWithJson } = await import("@/lib/geminiClient");
    const pending = generateTextWithJson("prompt");

    await vi.advanceTimersByTimeAsync(60_000);

    await expect(pending).resolves.toEqual({ title: "whole" });
    expect(mocks.generateContent).toHaveBeenCalledTimes(2);
  });

  it("logs parse metadata without the raw response when parsing fails", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test-key");
    const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    mocks.generateContent.mockResolvedValue(textResponse("not json at all"));

    const { generateTextWithJson } = await import("@/lib/geminiClient");
    const pending = generateTextWithJson("prompt");
    pending.catch(() => {});

    await vi.advanceTimersByTimeAsync(60_000);

    await expect(pending).rejects.toThrow("Gemini応答のJSONパースに失敗しました");
    expect(consoleErrorSpy).toHaveBeenCalledWith(
      expect.stringContaining("Response length:")
    );
    expect(consoleErrorSpy).not.toHaveBeenCalledWith(
      expect.stringContaining("not json at all")
    );
  });

  it("retries after a parse failure and succeeds on the next attempt", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test-key");
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    mocks.generateContent
      .mockResolvedValueOnce(textResponse("not json"))
      .mockResolvedValueOnce(textResponse('{"title": "second try"}'));

    const { generateTextWithJson } = await import("@/lib/geminiClient");
    const pending = generateTextWithJson("prompt");

    await vi.advanceTimersByTimeAsync(60_000);

    await expect(pending).resolves.toEqual({ title: "second try" });
    expect(mocks.generateContent).toHaveBeenCalledTimes(2);
  });

  it("gives up after the max retries and throws the parse error", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test-key");
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    mocks.generateContent.mockResolvedValue(textResponse("still not json"));

    const { generateTextWithJson } = await import("@/lib/geminiClient");
    const pending = generateTextWithJson("prompt");
    pending.catch(() => {});

    await vi.advanceTimersByTimeAsync(60_000);

    await expect(pending).rejects.toThrow("Gemini応答のJSONパースに失敗しました");
    expect(mocks.generateContent).toHaveBeenCalledTimes(3);
  });

  it("never leaks PRIVATE-CANARY-42 across fenced or overlong malformed responses (E-GEM-002)", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test-key");
    const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const overlongCanary = "```json\nPRIVATE-CANARY-42 " + "x".repeat(800) + "\n```";
    mocks.generateContent.mockResolvedValue(textResponse(overlongCanary));

    const { generateTextWithJson } = await import("@/lib/geminiClient");
    const pending = generateTextWithJson("prompt");
    pending.catch(() => {});

    await vi.advanceTimersByTimeAsync(60_000);

    await expect(pending).rejects.toThrow("Gemini応答のJSONパースに失敗しました");
    expect(consoleErrorSpy).toHaveBeenCalledTimes(3);
    for (const call of consoleErrorSpy.mock.calls) {
      const serialized = JSON.stringify(call);
      expect(serialized).not.toContain("PRIVATE-CANARY-42");
      expect(serialized).toContain("Response length:");
    }
  });

  it("charges one quota unit per provider attempt across timeout + JSON retries and stops when quota is exhausted (E-GEM-001)", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test-key");
    vi.stubEnv("GEMINI_DAILY_CALL_LIMIT", "5");
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });

    // Each of the 3 JSON attempts first times out (AbortError) then returns invalid JSON = up to 6 provider attempts.
    // With GEMINI_DAILY_CALL_LIMIT=5, the 6th provider attempt must be blocked before calling generateContent.
    mocks.generateContent
      .mockRejectedValueOnce(new DOMException("aborted", "AbortError"))
      .mockResolvedValueOnce(textResponse("malformed-1"))
      .mockRejectedValueOnce(new DOMException("aborted", "AbortError"))
      .mockResolvedValueOnce(textResponse("malformed-2"))
      .mockRejectedValueOnce(new DOMException("aborted", "AbortError"))
      .mockResolvedValueOnce(textResponse("malformed-3"));

    const { generateTextWithJson } = await import("@/lib/geminiClient");
    const pending = generateTextWithJson("prompt");
    pending.catch(() => {});

    await vi.advanceTimersByTimeAsync(60_000);

    await expect(pending).rejects.toThrow("AI利用量が本日の上限に達しました");
    // Only 5 provider calls were allowed; the 6th was rejected by consumeGeminiQuota before generateContent.
    expect(mocks.generateContent).toHaveBeenCalledTimes(5);
  });
});
