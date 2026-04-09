import { describe, it, expect } from "vitest";
import {
  buildInterviewSystemPrompt,
  buildNextQuestionPrompt,
  buildFirstQuestionPrompt,
  buildBookGenerationPrompt,
} from "@/lib/prompts";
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

  it("should include all 5 themes", () => {
    const prompt = buildInterviewSystemPrompt();
    expect(prompt).toContain("暮らし");
    expect(prompt).toContain("ハイライト");
    expect(prompt).toContain("大切");
    expect(prompt).toContain("転機");
    expect(prompt).toContain("未来");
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

  it("should request JSON output", () => {
    const prompt = buildBookGenerationPrompt(turns, "watercolor", 4);
    expect(prompt).toContain("JSON");
  });
});
