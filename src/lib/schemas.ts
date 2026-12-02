import { z } from "zod";
import {
  MAX_COMMENT_BODY_LENGTH,
  MAX_COMMENT_DISPLAY_NAME_LENGTH,
  MAX_IMAGE_PROMPT_LENGTH,
  MAX_PAGE_TEXT_LENGTH,
  MAX_TITLE_LENGTH,
} from "./validation";
import { CUSTOM_PLAN_CONFIG, FREE_BOOK_PAGES } from "./constants";

export const GeneratedPageSchema = z.object({
  text: z.string().trim().min(1).max(MAX_PAGE_TEXT_LENGTH),
  imagePrompt: z.string().trim().min(1).max(MAX_IMAGE_PROMPT_LENGTH),
});

export const BookContentSchema = z.object({
  title: z.string().trim().min(1).max(MAX_TITLE_LENGTH),
  // 画像一貫性の要: 全ページの画像プロンプトへ機械的に注入される固定キャラ記述。
  // .catch(undefined) により、モデルが null・空文字・非文字列・超過長を返しても
  // このフィールドだけが undefined に落ち、本文生成全体は失敗しない
  // （画像側がアンカー参照へフォールバックする）。
  characterSheet: z
    .string()
    .trim()
    .min(1)
    .max(MAX_IMAGE_PROMPT_LENGTH)
    .optional()
    .catch(undefined),
  pages: z.array(GeneratedPageSchema).min(FREE_BOOK_PAGES).max(CUSTOM_PLAN_CONFIG.maxPages),
});

export type BookContentParsed = z.infer<typeof BookContentSchema>;

export const PageEditSchema = z.object({
  text: z.string().trim().min(1).max(MAX_PAGE_TEXT_LENGTH),
});

export const BookTitleEditSchema = z.object({
  title: z.string().trim().min(1).max(MAX_TITLE_LENGTH),
});

const VisitorIdSchema = z
  .string()
  .trim()
  .min(8)
  .max(128)
  .regex(/^[A-Za-z0-9:_-]+$/);

export const EngagementQuerySchema = z.object({
  visitorId: VisitorIdSchema,
});

export const LikeRequestSchema = z.object({
  visitorId: VisitorIdSchema,
  liked: z.boolean(),
});

export const CommentRequestSchema = z.object({
  visitorId: VisitorIdSchema,
  displayName: z
    .string()
    .trim()
    .max(MAX_COMMENT_DISPLAY_NAME_LENGTH)
    .optional(),
  body: z.string().trim().min(1).max(MAX_COMMENT_BODY_LENGTH),
});

export const CommentModerationSchema = z.object({
  allowed: z.boolean(),
  reason: z.string().trim().max(160).optional(),
});
