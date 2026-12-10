import type { TurnData, BookContent } from "@/types";
import type { IllustrationStyle } from "@/lib/constants";
import { generateJsonFromImage, generateText, generateTextWithJson } from "./geminiClient";
import { isGeminiQuotaExceededError } from "./geminiQuota";
import { BookContentSchema } from "./schemas";
import {
  buildFirstQuestionPrompt,
  buildNextQuestionPrompt,
  buildBookGenerationPrompt,
  buildBookModerationPrompt,
  buildCommentModerationPrompt,
  buildImageModerationPrompt,
  type BookProfileModerationInput,
  type ExistingOpeningPage,
} from "./prompts";
import { CommentModerationSchema } from "./schemas";
import { DEFAULT_LOCALE } from "./i18n";
import type { SupportedLocale } from "./i18n";

const FALLBACK_FIRST_QUESTIONS: Record<SupportedLocale, string> = {
  ja: "久しぶり！最近は、何をして過ごす時間が多い？",
  en: "Long time no see! What do you spend most of your time on these days?",
};

const FALLBACK_NEXT_QUESTIONS: Record<SupportedLocale, readonly string[]> = {
  ja: [
    "最近の毎日で、印象に残っている出来事は？",
    "いまハマっていることや、楽しみにしていることは？",
    "あの頃から、いちばん変わったと思うことは？",
    "これから、やってみたいと思っていることは？",
  ],
  en: [
    "What recent moment from your daily life has stuck with you?",
    "What are you into these days, or looking forward to?",
    "What do you think has changed the most since the old days?",
    "What's something you'd like to try next?",
  ],
};

function isProductionLike(): boolean {
  return process.env.NODE_ENV === "production" || process.env.VERCEL_ENV === "production";
}

function shouldUseDevelopmentQuestionFallback(): boolean {
  return !isProductionLike();
}

function logDevelopmentFallback(context: string, error: unknown): void {
  console.warn(`[geminiText.${context}] Gemini unavailable; using local fallback question.`, error);
}

export function getFallbackNextQuestion(
  turns: TurnData[],
  locale: SupportedLocale = DEFAULT_LOCALE
): string {
  const questions = FALLBACK_NEXT_QUESTIONS[locale];
  const answeredCount = turns.filter((turn) => turn.role === "user").length;
  return (
    questions[Math.max(0, answeredCount - 1)] ??
    questions[questions.length - 1]
  );
}

export async function generateFirstQuestion(
  locale: SupportedLocale = DEFAULT_LOCALE
): Promise<string> {
  const prompt = buildFirstQuestionPrompt(locale);
  try {
    return await generateText(prompt, { quota: "interview" });
  } catch (error) {
    if (isGeminiQuotaExceededError(error)) return FALLBACK_FIRST_QUESTIONS[locale];
    if (!shouldUseDevelopmentQuestionFallback()) {
      throw error;
    }

    logDevelopmentFallback("generateFirstQuestion", error);
    return FALLBACK_FIRST_QUESTIONS[locale];
  }
}

export async function generateNextQuestion(
  turns: TurnData[],
  locale: SupportedLocale = DEFAULT_LOCALE
): Promise<string> {
  const prompt = buildNextQuestionPrompt(turns, locale);
  try {
    return await generateText(prompt, { quota: "interview" });
  } catch (error) {
    if (isGeminiQuotaExceededError(error)) return getFallbackNextQuestion(turns, locale);
    if (!shouldUseDevelopmentQuestionFallback()) {
      throw error;
    }

    logDevelopmentFallback("generateNextQuestion", error);
    return getFallbackNextQuestion(turns, locale);
  }
}

export type GenerateBookContentOptions = {
  existingOpeningPages?: ExistingOpeningPage[];
  skipDailyQuota?: boolean;
};

export async function generateBookContent(
  turns: TurnData[],
  style: IllustrationStyle,
  pageCount: number,
  locale: SupportedLocale = DEFAULT_LOCALE,
  options?: GenerateBookContentOptions
): Promise<BookContent> {
  const prompt =
    options?.existingOpeningPages && options.existingOpeningPages.length > 0
      ? buildBookGenerationPrompt(
          turns,
          style,
          pageCount,
          locale,
          options.existingOpeningPages
        )
      : buildBookGenerationPrompt(turns, style, pageCount, locale);
  const raw = options?.skipDailyQuota
    ? await generateTextWithJson<unknown>(prompt, { skipDailyQuota: true })
    : await generateTextWithJson<unknown>(prompt);

  const parsed = BookContentSchema.safeParse(raw);
  if (!parsed.success) {
    throw new Error(
      `Invalid book content from Gemini: ${parsed.error.issues.map((i) => i.message).join(", ")}`
    );
  }

  const validPages = parsed.data.pages.filter(
    (p) => p.text && p.imagePrompt
  );

  // The buyer ordered this many pages: a shorter book is a failed generation
  // (retried by the queue, then refunded), never a finished one.
  if (validPages.length < pageCount) {
    throw new Error(`Too few valid pages: ${validPages.length}`);
  }

  return {
    title: parsed.data.title,
    characterSheet: parsed.data.characterSheet,
    pages: validPages.slice(0, pageCount),
  };
}

// Audit M-5: books linked to a shelf are auto-published on completion, so the
// generated text passes one moderation gate first (same shape as comment
// moderation). Callers fail closed: on error the book is NOT published.
export async function moderateBookContent(
  content: {
    title: string;
    pageTexts: string[];
    profile?: BookProfileModerationInput;
  },
  locale: SupportedLocale = DEFAULT_LOCALE,
  options?: { skipDailyQuota?: boolean }
): Promise<{ allowed: boolean; reason?: string }> {
  const prompt = buildBookModerationPrompt(content.title, content.pageTexts, locale, content.profile);
  const raw = options?.skipDailyQuota
    ? await generateTextWithJson<unknown>(prompt, { skipDailyQuota: true })
    : await generateTextWithJson<unknown>(prompt);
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

/**
 * Reviews a photo the owner uploads in place of a generated picture or cover.
 * Family and class photos are the point of the feature, so people — children
 * included — are fine; what is refused is listed in the prompt. Callers fail
 * closed: on error the photo is NOT saved.
 */
export async function moderateUploadedImage(
  image: { bytes: Uint8Array; mimeType: "image/png" }
): Promise<{ allowed: boolean; reason?: string }> {
  const raw = await generateJsonFromImage<unknown>(buildImageModerationPrompt(), image);
  const parsed = CommentModerationSchema.safeParse(raw);

  if (!parsed.success) {
    throw new Error(
      `Invalid image moderation from Gemini: ${parsed.error.issues
        .map((i) => i.message)
        .join(", ")}`
    );
  }

  return parsed.data;
}

export async function moderateShareComment(
  comment: string,
  locale: SupportedLocale = DEFAULT_LOCALE,
  displayName?: string
): Promise<{ allowed: boolean; reason?: string }> {
  const prompt = buildCommentModerationPrompt(comment, locale, displayName);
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
