import type { TurnData, BookContent, IllustrationStyle } from "@/types";
import { generateText, generateTextWithJson } from "./geminiClient";
import {
  buildFirstQuestionPrompt,
  buildNextQuestionPrompt,
  buildBookGenerationPrompt,
} from "./prompts";

export async function generateFirstQuestion(): Promise<string> {
  const prompt = buildFirstQuestionPrompt();
  return generateText(prompt);
}

export async function generateNextQuestion(
  turns: TurnData[]
): Promise<string> {
  const prompt = buildNextQuestionPrompt(turns);
  return generateText(prompt);
}

export async function generateBookContent(
  turns: TurnData[],
  style: IllustrationStyle
): Promise<BookContent> {
  const prompt = buildBookGenerationPrompt(turns, style);
  const result = await generateTextWithJson<BookContent>(prompt);

  if (!result.title || !Array.isArray(result.pages) || result.pages.length === 0) {
    throw new Error("Invalid book content structure from Gemini");
  }

  const validPages = result.pages.filter(
    (p) => p.text && p.narration && p.imagePrompt
  );

  if (validPages.length < 4) {
    throw new Error(`Too few valid pages: ${validPages.length}`);
  }

  return {
    title: result.title,
    pages: validPages.slice(0, 6),
  };
}
