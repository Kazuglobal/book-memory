import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  generateText: vi.fn(),
}));

vi.mock("@/lib/geminiClient", () => ({
  generateText: mocks.generateText,
  generateTextWithJson: vi.fn(),
}));

describe("Gemini text fallbacks", () => {
  afterEach(() => {
    vi.clearAllMocks();
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("uses a local first-question fallback in development when Gemini is unavailable", async () => {
    vi.stubEnv("NODE_ENV", "development");
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    mocks.generateText.mockRejectedValue(new Error("API key expired"));

    const { generateFirstQuestion } = await import("@/lib/geminiText");
    const question = await generateFirstQuestion();

    expect(question).toContain("何をして過ごす時間");
    expect(warnSpy).toHaveBeenCalled();
    warnSpy.mockRestore();
  });

  it("uses a local next-question fallback in development when Gemini is unavailable", async () => {
    vi.stubEnv("NODE_ENV", "development");
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    mocks.generateText.mockRejectedValue(new Error("API key expired"));

    const { generateNextQuestion } = await import("@/lib/geminiText");
    const question = await generateNextQuestion([
      { id: "turn_1", turnIndex: 0, role: "assistant", content: "質問" },
      { id: "turn_2", turnIndex: 1, role: "user", content: "回答" },
    ]);

    expect(question).toContain("印象に残っている出来事");
    expect(warnSpy).toHaveBeenCalled();
    warnSpy.mockRestore();
  });

  it("does not hide Gemini failures in production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    mocks.generateText.mockRejectedValue(new Error("API key expired"));

    const { generateFirstQuestion } = await import("@/lib/geminiText");

    await expect(generateFirstQuestion()).rejects.toThrow("API key expired");
  });
});
