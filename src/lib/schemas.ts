import { z } from "zod";
import {
  MAX_PAGE_NARRATION_LENGTH,
  MAX_PAGE_TEXT_LENGTH,
  MAX_TITLE_LENGTH,
} from "./validation";
import { CUSTOM_PLAN_CONFIG } from "./constants";

export const GeneratedPageSchema = z.object({
  text: z.string().trim().min(1).max(MAX_PAGE_TEXT_LENGTH),
  narration: z.string().trim().min(1).max(MAX_PAGE_NARRATION_LENGTH),
  imagePrompt: z.string().min(1),
});

export const BookContentSchema = z.object({
  title: z.string().trim().min(1).max(MAX_TITLE_LENGTH),
  pages: z.array(GeneratedPageSchema).min(3).max(CUSTOM_PLAN_CONFIG.maxPages),
});

export type BookContentParsed = z.infer<typeof BookContentSchema>;

export const PageEditSchema = z.object({
  text: z.string().trim().min(1).max(MAX_PAGE_TEXT_LENGTH),
  narration: z
    .string()
    .trim()
    .min(1)
    .max(MAX_PAGE_NARRATION_LENGTH)
    .optional(),
});

export const BookTitleEditSchema = z.object({
  title: z.string().trim().min(1).max(MAX_TITLE_LENGTH),
});
