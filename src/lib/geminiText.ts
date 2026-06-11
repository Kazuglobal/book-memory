import type { TurnData, BookContent } from "@/types";
import type { IllustrationStyle } from "@/lib/constants";
import { generateText, generateTextWithJson } from "./geminiClient";
import { BookContentSchema } from "./schemas";
import {
  buildFirstQuestionPrompt,
  buildNextQuestionPrompt,
  buildBookGenerationPrompt,
  buildBookModerationPrompt,
  buildCommentModerationPrompt,
} from "./prompts";
import { CommentModerationSchema } from "./schemas";

const FALLBACK_FIRST_QUESTION =
  "まずは、今でも心に残っている思い出をひとつ教えてください。いつ、どこで、誰と過ごした出来事でしたか？";

const FALLBACK_NEXT_QUESTIONS = [
  "その出来事の中で、特に印象に残っている景色や音、匂いはありますか？",
  "一緒にいた方とは、どんな会話をしたり、どんな表情を交わしたりしましたか？",
  "その思い出は、今のあなたにどんな気持ちや価値観を残していますか？",
  "最後に、その思い出を絵本にするとしたら、誰にどんな言葉を届けたいですか？",
];

function isProductionLike(): boolean {
  return process.env.NODE_ENV === "production" || process.env.VERCEL_ENV === "production";
}

function shouldUseDevelopmentQuestionFallback(): boolean {
  return !isProductionLike();
}

function logDevelopmentFallback(context: string, error: unknown): void {
  console.warn(`[geminiText.${context}] Gemini unavailable; using local fallback question.`, error);
}

export function getFallbackNextQuestion(turns: TurnData[]): string {
  const answeredCount = turns.filter((turn) => turn.role === "user").length;
  return (
    FALLBACK_NEXT_QUESTIONS[Math.max(0, answeredCount - 1)] ??
    FALLBACK_NEXT_QUESTIONS[FALLBACK_NEXT_QUESTIONS.length - 1]
  );
}

export async function generateFirstQuestion(): Promise<string> {
  const prompt = buildFirstQuestionPrompt();
  try {
    return await generateText(prompt);
  } catch (error) {
    if (!shouldUseDevelopmentQuestionFallback()) {
      throw error;
    }

    logDevelopmentFallback("generateFirstQuestion", error);
    return FALLBACK_FIRST_QUESTION;
  }
}

export async function generateNextQuestion(
  turns: TurnData[]
): Promise<string> {
  const prompt = buildNextQuestionPrompt(turns);
  try {
    return await generateText(prompt);
  } catch (error) {
    if (!shouldUseDevelopmentQuestionFallback()) {
      throw error;
    }

    logDevelopmentFallback("generateNextQuestion", error);
    return getFallbackNextQuestion(turns);
  }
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
    (p) => p.text && p.imagePrompt
  );

  if (validPages.length < 3) {
    throw new Error(`Too few valid pages: ${validPages.length}`);
  }

  return {
    title: parsed.data.title,
    pages: validPages.slice(0, pageCount),
  };
}

// Audit M-5: books linked to a shelf are auto-published on completion, so the
// generated text passes one moderation gate first (same shape as comment
// moderation). Callers fail closed: on error the book is NOT published.
export async function moderateBookContent(content: {
  title: string;
  pageTexts: string[];
}): Promise<{ allowed: boolean; reason?: string }> {
  const prompt = buildBookModerationPrompt(content.title, content.pageTexts);
  const raw = await generateTextWithJson<unknown>(prompt);
  const parsed = CommentModerationSchema.safeParse(raw);

  if (!parsed.success) {
    throw new Error(
      `Invalid book moderation from Gemini: ${parsed.error.issues
        .map((i) => i.message)
        .join(", ")}`
    );
  }

  return parsed.data;
}

export async function moderateShareComment(
  comment: string
): Promise<{ allowed: boolean; reason?: string }> {
  const prompt = buildCommentModerationPrompt(comment);
  const raw = await generateTextWithJson<unknown>(prompt);
  const parsed = CommentModerationSchema.safeParse(raw);

  if (!parsed.success) {
    throw new Error(
      `Invalid comment moderation from Gemini: ${parsed.error.issues
        .map((i) => i.message)
        .join(", ")}`
    );
  }

  return parsed.data;
}
