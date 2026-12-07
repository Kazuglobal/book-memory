import { afterEach, describe, expect, it, vi } from "vitest";
import type { TurnData } from "@/types";

const mocks = vi.hoisted(() => ({
  generateText: vi.fn(),
  generateTextWithJson: vi.fn(),
}));

vi.mock("@/lib/geminiClient", () => ({
  generateText: mocks.generateText,
  generateTextWithJson: mocks.generateTextWithJson,
}));

const turns: TurnData[] = [
  { id: "turn_1", turnIndex: 0, role: "assistant", content: "How have you been?" },
  { id: "turn_2", turnIndex: 1, role: "user", content: "I moved to Fukuoka" },
];

describe("geminiText locale passthrough (geminiClient mocked)", () => {
  afterEach(() => {
    vi.clearAllMocks();
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("generateFirstQuestion passes locale to buildFirstQuestionPrompt", async () => {
    mocks.generateText.mockResolvedValue("What do you do these days?");

    const { generateFirstQuestion } = await import("@/lib/geminiText");
    const { buildFirstQuestionPrompt } = await import("@/lib/prompts");

    await generateFirstQuestion("en");
    expect(mocks.generateText).toHaveBeenCalledWith(
      buildFirstQuestionPrompt("en"),
      { quota: "interview" }
    );

    await generateFirstQuestion();
    expect(mocks.generateText).toHaveBeenLastCalledWith(
      buildFirstQuestionPrompt("ja"),
      { quota: "interview" }
    );
  });

  it("generateNextQuestion passes locale to buildNextQuestionPrompt", async () => {
    mocks.generateText.mockResolvedValue("What are you into lately?");

    const { generateNextQuestion } = await import("@/lib/geminiText");
    const { buildNextQuestionPrompt } = await import("@/lib/prompts");

    await generateNextQuestion(turns, "en");
    expect(mocks.generateText).toHaveBeenCalledWith(
      buildNextQuestionPrompt(turns, "en"),
      { quota: "interview" }
    );

    await generateNextQuestion(turns);
    expect(mocks.generateText).toHaveBeenLastCalledWith(
      buildNextQuestionPrompt(turns, "ja"),
      { quota: "interview" }
    );
  });

  it("generateBookContent passes locale to buildBookGenerationPrompt", async () => {
    mocks.generateTextWithJson.mockResolvedValue({
      title: "A New Chapter",
      characterSheet: "MAIN: a man in his 40s. PALETTE: mustard yellow",
      pages: [
        { text: "Page one text", imagePrompt: "MAIN stands at the harbor" },
        { text: "Page two text", imagePrompt: "MAIN walks through a market" },
        { text: "Page three text", imagePrompt: "MAIN sits under a tree" },
      ],
    });

    const { generateBookContent } = await import("@/lib/geminiText");
    const { buildBookGenerationPrompt } = await import("@/lib/prompts");

    await generateBookContent(turns, "watercolor", 3, "en");
    expect(mocks.generateTextWithJson).toHaveBeenCalledWith(
      buildBookGenerationPrompt(turns, "watercolor", 3, "en")
    );

    await generateBookContent(turns, "watercolor", 3);
    expect(mocks.generateTextWithJson).toHaveBeenLastCalledWith(
      buildBookGenerationPrompt(turns, "watercolor", 3, "ja")
    );
  });
});

describe("geminiText locale-aware fallbacks", () => {
  afterEach(() => {
    vi.clearAllMocks();
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("getFallbackNextQuestion keeps the ja questions when locale is omitted", async () => {
    const { getFallbackNextQuestion } = await import("@/lib/geminiText");

    expect(getFallbackNextQuestion(turns)).toBe(
      getFallbackNextQuestion(turns, "ja")
    );
    expect(getFallbackNextQuestion(turns)).toContain("印象に残っている出来事");
  });

  it("getFallbackNextQuestion returns English questions for en", async () => {
    const { getFallbackNextQuestion } = await import("@/lib/geminiText");

    const question = getFallbackNextQuestion(turns, "en");
    expect(question).toContain("stuck with you");
    expect(question).not.toMatch(/[぀-ヿ㐀-䶿一-鿿]/);

    // 回答が増えるごとに次の英語質問へ進む
    const moreTurns: TurnData[] = [
      ...turns,
      { id: "turn_3", turnIndex: 2, role: "assistant", content: "Nice!" },
      { id: "turn_4", turnIndex: 3, role: "user", content: "I opened a cafe" },
    ];
    expect(getFallbackNextQuestion(moreTurns, "en")).toContain(
      "looking forward to"
    );
  });

  it("uses an English first-question fallback in development for en", async () => {
    vi.stubEnv("NODE_ENV", "development");
    const warnSpy = vi
      .spyOn(console, "warn")
      .mockImplementation(() => undefined);
    mocks.generateText.mockRejectedValue(new Error("API key expired"));

    const { generateFirstQuestion } = await import("@/lib/geminiText");
    const question = await generateFirstQuestion("en");

    expect(question).toContain("Long time no see");
    expect(question).not.toMatch(/[぀-ヿ㐀-䶿一-鿿]/);
    expect(warnSpy).toHaveBeenCalled();
    warnSpy.mockRestore();
  });

  it("uses an English next-question fallback in development for en", async () => {
    vi.stubEnv("NODE_ENV", "development");
    const warnSpy = vi
      .spyOn(console, "warn")
      .mockImplementation(() => undefined);
    mocks.generateText.mockRejectedValue(new Error("API key expired"));

    const { generateNextQuestion } = await import("@/lib/geminiText");
    const question = await generateNextQuestion(turns, "en");

    expect(question).toContain("stuck with you");
    expect(warnSpy).toHaveBeenCalled();
    warnSpy.mockRestore();
  });

  it("keeps the ja fallback byte-identical when locale is omitted (dev)", async () => {
    vi.stubEnv("NODE_ENV", "development");
    const warnSpy = vi
      .spyOn(console, "warn")
      .mockImplementation(() => undefined);
    mocks.generateText.mockRejectedValue(new Error("API key expired"));

    const { generateFirstQuestion } = await import("@/lib/geminiText");
    const question = await generateFirstQuestion();

    expect(question).toBe("久しぶり！最近は、何をして過ごす時間が多い？");
    warnSpy.mockRestore();
  });
});

// Review 2026-12-02: the floor for every plan had become the free book's two
// pages, so a 16-page order could be delivered, unrefunded, with two.
describe("generateBookContent page count", () => {
  afterEach(() => {
    vi.clearAllMocks();
    vi.resetModules();
  });

  function givenPages(count: number) {
    mocks.generateTextWithJson.mockResolvedValue({
      title: "思い出",
      pages: Array.from({ length: count }, (_, i) => ({
        text: `本文 ${i + 1}`,
        imagePrompt: `Scene ${i + 1}`,
      })),
    });
  }

  it.each([
    [2, 6],
    [8, 10],
  ])("rejects %i pages for a %i-page order", async (returned, ordered) => {
    givenPages(returned);
    const { generateBookContent } = await import("@/lib/geminiText");
    await expect(generateBookContent(turns, "watercolor", ordered)).rejects.toThrow(
      `Too few valid pages: ${returned}`
    );
  });

  it.each([
    [2, 2],
    [11, 10],
  ])("accepts %i pages for a %i-page order", async (returned, ordered) => {
    givenPages(returned);
    const { generateBookContent } = await import("@/lib/geminiText");
    const content = await generateBookContent(turns, "watercolor", ordered);
    expect(content.pages).toHaveLength(ordered);
  });
});
