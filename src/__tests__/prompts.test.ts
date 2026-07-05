import { describe, it, expect } from "vitest";
import {
  buildInterviewSystemPrompt,
  buildNextQuestionPrompt,
  buildFirstQuestionPrompt,
  buildBookGenerationPrompt,
  buildCoverPreviewPrompt,
} from "@/lib/prompts";
import { buildAnchoredImagePrompts } from "@/lib/geminiImage";
import type { TurnData } from "@/types";

describe("buildInterviewSystemPrompt", () => {
  it("should use 旧友 role, not インタビュアー", () => {
    const prompt = buildInterviewSystemPrompt();
    expect(prompt).toContain("旧友");
    expect(prompt).not.toContain("インタビュアー");
  });

  it("should be frank tone, not formal", () => {
    const prompt = buildInterviewSystemPrompt();
    expect(prompt).toContain("フランク");
  });

  it("should include all 5 kinkyo themes", () => {
    const prompt = buildInterviewSystemPrompt();
    expect(prompt).toContain("暮らし");
    expect(prompt).toContain("ハマって");
    expect(prompt).toContain("大切");
    expect(prompt).toContain("変わった");
    expect(prompt).toContain("未来");
  });

  it("should focus on kinkyo (now), not past memories", () => {
    const prompt = buildInterviewSystemPrompt();
    expect(prompt).toContain("近況");
    expect(prompt).not.toContain("ハイライト");
    expect(prompt).not.toContain("転機");
  });

  it("should declare the 5-question basic flow with a max of 7", () => {
    const prompt = buildInterviewSystemPrompt();
    expect(prompt).toContain("5問");
    expect(prompt).toContain("7問");
  });

  it("should not reference elderly/高齢者", () => {
    const prompt = buildInterviewSystemPrompt();
    expect(prompt).not.toContain("高齢者");
    expect(prompt).not.toContain("お年寄り");
  });
});

describe("buildFirstQuestionPrompt", () => {
  it("should include system prompt content", () => {
    const prompt = buildFirstQuestionPrompt();
    expect(prompt).toContain("旧友");
    expect(prompt).toContain("1問目");
  });
});

describe("buildNextQuestionPrompt", () => {
  it("should include conversation history", () => {
    const turns: TurnData[] = [
      { id: "1", turnIndex: 0, role: "assistant", content: "最近どう？" },
      { id: "2", turnIndex: 1, role: "user", content: "元気だよ" },
    ];
    const prompt = buildNextQuestionPrompt(turns);
    expect(prompt).toContain("最近どう？");
    expect(prompt).toContain("元気だよ");
  });
});

describe("buildBookGenerationPrompt", () => {
  const turns: TurnData[] = [
    { id: "1", turnIndex: 0, role: "assistant", content: "最近どう？" },
    { id: "2", turnIndex: 1, role: "user", content: "引っ越ししたよ" },
    { id: "3", turnIndex: 2, role: "assistant", content: "どこに？" },
    { id: "4", turnIndex: 3, role: "user", content: "東京から福岡に" },
  ];

  it("should accept pageCount parameter", () => {
    const prompt = buildBookGenerationPrompt(turns, "watercolor", 6);
    expect(prompt).toContain("6");
  });

  it("should include illustration style modifier", () => {
    const prompt = buildBookGenerationPrompt(turns, "watercolor", 4);
    expect(prompt).toContain("watercolor");
  });

  it("should include interview content", () => {
    const prompt = buildBookGenerationPrompt(turns, "storybook", 4);
    expect(prompt).toContain("引っ越ししたよ");
    expect(prompt).toContain("東京から福岡に");
  });

  it("should use frank/casual tone instructions", () => {
    const prompt = buildBookGenerationPrompt(turns, "watercolor", 4);
    // Should not use formal elderly-targeted language
    expect(prompt).not.toContain("高齢者");
  });

  it("should instruct 200〜300文字程度 per page, not 40文字以内", () => {
    const prompt = buildBookGenerationPrompt(turns, "watercolor", 4);
    expect(prompt).toContain("200〜300文字程度");
    expect(prompt).not.toContain("40文字以内");
  });

  it("should ask body text to use kanji naturally for adult readers", () => {
    const prompt = buildBookGenerationPrompt(turns, "watercolor", 4);
    expect(prompt).toContain("意味が伝わる一般的な漢字は自然に使い");
    expect(prompt).toContain("大人向けの自然な物語調");
    expect(prompt).toContain("ひらがなばかりにしない");
  });

  it("should request JSON output", () => {
    const prompt = buildBookGenerationPrompt(turns, "watercolor", 4);
    expect(prompt).toContain("JSON");
  });

  it("should require recurring character details in every image prompt", () => {
    const prompt = buildBookGenerationPrompt(turns, "watercolor", 4);
    expect(prompt).toContain("キャラクター一貫性");
    expect(prompt).toContain("年齢層、髪型、髪色、体型、服装、服の色");
    expect(prompt).toContain("same recurring main character");
    expect(prompt).toContain("同一の英語キャラクター記述を必ず繰り返す");
    expect(prompt).toContain("2ページ目以降も、その固定デザインを省略しない");
  });
});

describe("buildCoverPreviewPrompt", () => {
  const turns: TurnData[] = [
    { id: "1", turnIndex: 0, role: "assistant", content: "最近どう？" },
    { id: "2", turnIndex: 1, role: "user", content: "福岡でカフェをはじめたよ" },
  ];

  it("includes interview answers wrapped as user_answer", () => {
    const prompt = buildCoverPreviewPrompt(turns, "watercolor");
    expect(prompt).toContain("福岡でカフェをはじめたよ");
    expect(prompt).toContain("<user_answer>");
  });

  it("includes the style modifier and the no-face rule", () => {
    const prompt = buildCoverPreviewPrompt(turns, "watercolor");
    expect(prompt).toContain("watercolor");
    expect(prompt).toContain("顔は描かず");
  });

  it("asks for a single cover prompt only", () => {
    const prompt = buildCoverPreviewPrompt(turns, "storybook");
    expect(prompt).toContain("表紙");
    expect(prompt).toContain("英語の画像プロンプトのみ");
  });
});

describe("buildAnchoredImagePrompts", () => {
  it("should keep page 0 prompt unchanged and inject it into later pages", () => {
    const prompts = buildAnchoredImagePrompts([
      { pageIndex: 0, imagePrompt: "storybook cover anchor" },
      { pageIndex: 1, imagePrompt: "child running through the park" },
      { pageIndex: 2, imagePrompt: "family eating dinner together" },
    ]);

    expect(prompts[0].finalPrompt).toBe("storybook cover anchor");
    expect(prompts[1].finalPrompt).toContain("[Style reference – established in page 0]");
    expect(prompts[1].finalPrompt).toContain("storybook cover anchor");
    expect(prompts[1].finalPrompt).toContain("recurring character silhouette");
    expect(prompts[1].finalPrompt).toContain("signature accessories");
    expect(prompts[1].finalPrompt).toContain("Do not introduce visible facial details");
    expect(prompts[1].finalPrompt).toContain("This is page 2 of 3.");
    expect(prompts[2].finalPrompt).toContain("storybook cover anchor");
    expect(prompts[2].finalPrompt).toContain("This is page 3 of 3.");
  });

  it("should leave a single-page book unchanged", () => {
    const prompts = buildAnchoredImagePrompts([
      { pageIndex: 0, imagePrompt: "single image prompt" },
    ]);

    expect(prompts).toEqual([
      {
        pageIndex: 0,
        imagePrompt: "single image prompt",
        finalPrompt: "single image prompt",
      },
    ]);
  });
});
