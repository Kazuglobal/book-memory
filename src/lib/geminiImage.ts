import { Modality } from "@google/genai";
import { getClient, IMAGE_MODEL } from "./geminiClient";
import { prisma } from "./prisma";
import * as fs from "fs";
import * as path from "path";
import type { GeminiImageResult } from "@/types";

const MAX_RETRIES = 2;
const RETRY_DELAY_MS = 2000;
const CONCURRENCY = 2;

async function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function generateSingleImage(
  prompt: string,
  outputPath: string,
  attempt: number = 1
): Promise<GeminiImageResult> {
  try {
    const ai = getClient();
    const response = await ai.models.generateContent({
      model: IMAGE_MODEL,
      contents: [{ parts: [{ text: prompt }] }],
      config: {
        responseModalities: [Modality.IMAGE, Modality.TEXT],
      },
    });

    const parts = response.candidates?.[0]?.content?.parts ?? [];

    for (const part of parts) {
      if (part.inlineData?.data) {
        const outputDir = path.dirname(outputPath);
        if (!fs.existsSync(outputDir)) {
          fs.mkdirSync(outputDir, { recursive: true });
        }
        const buffer = Buffer.from(part.inlineData.data, "base64");
        fs.writeFileSync(outputPath, buffer);
        return { success: true, imagePath: outputPath };
      }
    }

    throw new Error("No image data in Gemini response");
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);

    if (attempt <= MAX_RETRIES) {
      const delayMs = RETRY_DELAY_MS * Math.pow(2, attempt - 1);
      console.error(
        `[geminiImage] Attempt ${attempt} failed: ${errorMessage}. Retrying in ${delayMs}ms...`
      );
      await sleep(delayMs);
      return generateSingleImage(prompt, outputPath, attempt + 1);
    }

    console.error(`[geminiImage] All attempts failed for ${outputPath}`);
    return { success: false, error: errorMessage };
  }
}

export async function generateBookImages(
  bookId: string,
  pages: { pageIndex: number; imagePrompt: string }[]
): Promise<void> {
  const bookDir = path.join(process.cwd(), "public", "books", bookId);
  if (!fs.existsSync(bookDir)) {
    fs.mkdirSync(bookDir, { recursive: true });
  }

  // Process in batches
  const chunks: typeof pages[] = [];
  for (let i = 0; i < pages.length; i += CONCURRENCY) {
    chunks.push(pages.slice(i, i + CONCURRENCY));
  }

  let allSuccess = true;

  for (const chunk of chunks) {
    const results = await Promise.all(
      chunk.map(async (page) => {
        const outputPath = path.join(
          bookDir,
          `page-${String(page.pageIndex).padStart(2, "0")}.png`
        );
        const relPath = `/books/${bookId}/page-${String(page.pageIndex).padStart(2, "0")}.png`;

        // Update status to generating
        await prisma.page.updateMany({
          where: { bookId, pageIndex: page.pageIndex },
          data: { imageStatus: "generating" },
        });

        const result = await generateSingleImage(page.imagePrompt, outputPath);

        if (result.success) {
          await prisma.page.updateMany({
            where: { bookId, pageIndex: page.pageIndex },
            data: { imagePath: relPath, imageStatus: "completed" },
          });
        } else {
          allSuccess = false;
          await prisma.page.updateMany({
            where: { bookId, pageIndex: page.pageIndex },
            data: { imagePath: "/placeholder.svg", imageStatus: "failed" },
          });
        }

        return result;
      })
    );
  }

  // Update book status
  await prisma.book.update({
    where: { id: bookId },
    data: { status: allSuccess ? "completed" : "partial" },
  });
}
