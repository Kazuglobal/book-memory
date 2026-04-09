import type { TurnData, BookContent } from "@/types";
import type { IllustrationStyle } from "@/lib/constants";
import { generateText, generateTextWithJson } from "./geminiClient";
import { BookContentSchema } from "./schemas";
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
  style: IllustrationStyle,
  pageCount: number
): Promise<BookContent> {
  const prompt = buildBookGenerationPrompt(turns, style, pageCount);
  const raw = await generateTextWithJson<unknown>(prompt);

  const parsed = BookContentSchema.safeParse(raw);
  if (!parsed.success) {
    throw new Error(
      `Invalid book content from Gemini: ${parsed.error.issues.map((i) => i.message).join(", ")}`
    );
  }

  const validPages = parsed.data.pages.filter(
    (p) => p.text && p.narration && p.imagePrompt
  );

  if (validPages.length < 3) {
    throw new Error(`Too few valid pages: ${validPages.length}`);
  }

  return {
    title: parsed.data.title,
    pages: validPages.slice(0, pageCount),
  };
}
