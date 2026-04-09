import { z } from "zod";

export const GeneratedPageSchema = z.object({
  text: z.string().min(1),
  narration: z.string().min(1),
  imagePrompt: z.string().min(1),
});

export const BookContentSchema = z.object({
  title: z.string().min(1).max(30),
  pages: z.array(GeneratedPageSchema).min(3).max(10),
});

export type BookContentParsed = z.infer<typeof BookContentSchema>;
