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

  it("should include all 5 life-path themes", () => {
    const prompt = buildInterviewSystemPrompt();
    expect(prompt).toContain("卒業のあとの一歩");
    expect(prompt).toContain("歩んできた道");
    expect(prompt).toContain("その頃の一場面");
    expect(prompt).toContain("今の暮らし");
    expect(prompt).toContain("これから");
  });

  it("should avoid assumptions and make the person's current life understandable", () => {
    const prompt = buildInterviewSystemPrompt();
    expect(prompt).toContain("同級生");
    expect(prompt).toContain("仕事、結婚、子ども、健康状態があることを前提にしない");
    expect(prompt).toContain("1回に聞くことは1つだけ");
    expect(prompt).toContain("具体的な様子");
  });

  // 2026-09-30: 趣旨は「卒業してどんな人生をたどったか・今何をしているか」。
  it("asks about life since graduation and life now, not only school-days memories", () => {
    const prompt = buildInterviewSystemPrompt();
    expect(prompt).toContain("卒業してからどんな人生をたどってきたか");
    expect(prompt).toContain("今は何をしているか");
    expect(prompt).toContain("卒業のあとの一歩");
    expect(prompt).toContain("今の暮らし");
    expect(prompt).not.toContain("ハイライト");
  });

  it("frames the English interview the same way", () => {
    const prompt = buildInterviewSystemPrompt("en");
    expect(prompt).toContain("since graduation");
    expect(prompt).toContain("what they are doing now");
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

  it("should prioritize an uncovered theme instead of repeating an answer", () => {
    const turns: TurnData[] = [
      { id: "1", turnIndex: 0, role: "assistant", content: "最近は何してる？" },
      { id: "2", turnIndex: 1, role: "user", content: "京都でパン屋をしているよ" },
    ];
    const prompt = buildNextQuestionPrompt(turns);
    expect(prompt).toContain("まだ伝わっていないテーマ");
    expect(prompt).toContain("回答済みの事実確認は避けて");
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

  it("should require a fixed character sheet with tokens and a palette", () => {
    const prompt = buildBookGenerationPrompt(turns, "watercolor", 4);
    expect(prompt).toContain("キャラクターシート");
    expect(prompt).toContain("characterSheet");
    expect(prompt).toContain("PALETTE:");
    expect(prompt).toContain("MAIN, FRIEND, DOG");
    expect(prompt).toContain("no visible facial features");
    expect(prompt).toContain("物語の途中で一切変更しない");
  });

  it("should require scene-only image prompts that reference character tokens", () => {
    const prompt = buildBookGenerationPrompt(turns, "watercolor", 4);
    expect(prompt).toContain("「場面」だけを描写");
    expect(prompt).toContain("トークン + 短い1行タグ");
    expect(prompt).toContain("スタイルはシステム側で全ページ共通に付与される");
    expect(prompt).toContain("60語以内");
    expect(prompt).toContain("後ろ姿・シルエット・遠景");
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

describe("buildAnchoredImagePrompts with consistency options", () => {
  const pages = [
    { pageIndex: 0, imagePrompt: "MAIN stands at the harbor at dawn" },
    { pageIndex: 1, imagePrompt: "MAIN walks through a market street" },
    { pageIndex: 2, imagePrompt: "MAIN sits under a large tree at dusk" },
  ];
  const characterSheet =
    "MAIN: a man in his 40s, short black hair, mustard-yellow cardigan. PALETTE: mustard yellow, cream white";
  const styleModifier = "soft watercolor illustration, gentle pastel colors";

  it("composes every page (including page 0) with the same skeleton", () => {
    const prompts = buildAnchoredImagePrompts(pages, {
      characterSheet,
      styleModifier,
    });

    for (const prompt of prompts) {
      expect(prompt.finalPrompt).toContain(
        "[Art style — apply identically on every page]"
      );
      expect(prompt.finalPrompt).toContain(styleModifier);
      expect(prompt.finalPrompt).toContain(
        "[Recurring characters — same fixed design on every page]"
      );
      expect(prompt.finalPrompt).toContain(characterSheet);
      expect(prompt.finalPrompt).toContain("[Consistency rules]");
      expect(prompt.finalPrompt).toContain("exact same hairstyle");
      expect(prompt.finalPrompt).toContain("Do not render text");
    }
  });

  it("orders blocks as style → characters → scene → rules", () => {
    const [first] = buildAnchoredImagePrompts(pages, {
      characterSheet,
      styleModifier,
    });

    const styleIndex = first.finalPrompt.indexOf("[Art style");
    const characterIndex = first.finalPrompt.indexOf("[Recurring characters");
    const sceneIndex = first.finalPrompt.indexOf("[Scene — page 1 of 3");
    const rulesIndex = first.finalPrompt.indexOf("[Consistency rules]");

    expect(styleIndex).toBeGreaterThanOrEqual(0);
    expect(characterIndex).toBeGreaterThan(styleIndex);
    expect(sceneIndex).toBeGreaterThan(characterIndex);
    expect(rulesIndex).toBeGreaterThan(sceneIndex);
  });

  it("numbers each page within the same picture book", () => {
    const prompts = buildAnchoredImagePrompts(pages, { characterSheet });

    expect(prompts[0].finalPrompt).toContain(
      "[Scene — page 1 of 3 of the same picture book]"
    );
    expect(prompts[1].finalPrompt).toContain(
      "[Scene — page 2 of 3 of the same picture book]"
    );
    expect(prompts[2].finalPrompt).toContain(
      "[Scene — page 3 of 3 of the same picture book]"
    );
  });

  it("injects the page-1 scene as character reference for later pages when characterSheet is missing", () => {
    const prompts = buildAnchoredImagePrompts(pages, { styleModifier });

    // 1ページ目: スタイルのみ、キャラブロック・参照ブロックなし
    expect(prompts[0].finalPrompt).toContain(styleModifier);
    expect(prompts[0].finalPrompt).not.toContain("[Recurring characters");
    expect(prompts[0].finalPrompt).not.toContain("[Character reference");
    expect(prompts[0].finalPrompt).toContain("[Consistency rules]");

    // 後続ページ: 1ページ目のシーンがキャラ参照として注入される
    for (const prompt of prompts.slice(1)) {
      expect(prompt.finalPrompt).toContain(
        "[Character reference — scene from page 1 of the same book"
      );
      expect(prompt.finalPrompt).toContain("MAIN stands at the harbor at dawn");
    }
  });

  it("does not inject the fallback character reference when characterSheet is present", () => {
    const prompts = buildAnchoredImagePrompts(pages, {
      characterSheet,
      styleModifier,
    });

    for (const prompt of prompts) {
      expect(prompt.finalPrompt).not.toContain("[Character reference");
    }
  });

  it("falls back to legacy anchoring when options are empty", () => {
    const prompts = buildAnchoredImagePrompts(pages, {});

    expect(prompts[0].finalPrompt).toBe("MAIN stands at the harbor at dawn");
    expect(prompts[1].finalPrompt).toContain(
      "[Style reference – established in page 0]"
    );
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
