import { Modality } from "@google/genai";
import { getClient, IMAGE_MODEL } from "./geminiClient";
import { prisma } from "./prisma";
import { getBookAssetStorage } from "./storage";
import type { GeminiImageResult } from "@/types";

const MAX_RETRIES = 2;
const RETRY_DELAY_MS = 2000;
const CONCURRENCY = 2;

type ImagePromptInput = { pageIndex: number; imagePrompt: string };
type AnchoredImagePrompt = ImagePromptInput & { finalPrompt: string };
export type GenerationStatus = "completed" | "partial" | "failed";

async function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function generateSingleImage(
  prompt: string,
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
        return {
          success: true,
          imageBytes: Buffer.from(part.inlineData.data, "base64"),
        };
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

    console.error("[geminiImage] All attempts failed while generating image bytes");
    return { success: false, error: errorMessage };
  }
}

export function buildAnchoredImagePrompts(
  pages: ImagePromptInput[]
): AnchoredImagePrompt[] {
  if (pages.length === 0) {
    return [];
  }

  const sortedPages = [...pages].sort((left, right) => left.pageIndex - right.pageIndex);
  const [anchorPage, ...remainingPages] = sortedPages;
  const totalPages = sortedPages.length;

  return [
    { ...anchorPage, finalPrompt: anchorPage.imagePrompt },
    ...remainingPages.map((page) => ({
      ...page,
      finalPrompt: `${page.imagePrompt}

[Style reference – established in page 0]
${anchorPage.imagePrompt}

Keep consistent across all pages: character appearance (face, clothing, proportions),
color palette, brushstroke texture, lighting direction, and line weight.
This is page ${page.pageIndex + 1} of ${totalPages}.`,
    })),
  ];
}

export async function persistBookGenerationStatus(
  bookId: string,
  status: GenerationStatus
): Promise<GenerationStatus> {
  await prisma.book.update({
    where: { id: bookId },
    data: { status },
  });
  return status;
}

export async function generateBookImages(
  bookId: string,
  pages: ImagePromptInput[]
): Promise<GenerationStatus> {
  const anchoredPages = buildAnchoredImagePrompts(pages);
  const storage = getBookAssetStorage();

  let allSuccess = true;

  const processPage = async (page: AnchoredImagePrompt) => {
    const pageId = `page-${String(page.pageIndex).padStart(2, "0")}`;

    await prisma.page.updateMany({
      where: { bookId, pageIndex: page.pageIndex },
      data: { imageStatus: "generating" },
    });

    const result = await generateSingleImage(page.finalPrompt);

    if (result.success && result.imageBytes) {
      const storageKey = await storage.savePageImageBytes({
        bookId,
        pageId,
        bytes: result.imageBytes,
      });

      await prisma.page.updateMany({
        where: { bookId, pageIndex: page.pageIndex },
        data: {
          imagePath: storage.resolvePageImageUrl(storageKey),
          imageStatus: "completed",
        },
      });
      return;
    }

    allSuccess = false;
    await prisma.page.updateMany({
      where: { bookId, pageIndex: page.pageIndex },
      data: { imagePath: "/placeholder.svg", imageStatus: "failed" },
    });
  };

  const [anchorPage, ...remainingPages] = anchoredPages;

  if (anchorPage) {
    await processPage(anchorPage);
  }

  const chunks: AnchoredImagePrompt[][] = [];
  for (let i = 0; i < remainingPages.length; i += CONCURRENCY) {
    chunks.push(remainingPages.slice(i, i + CONCURRENCY));
  }

  for (const chunk of chunks) {
    await Promise.all(chunk.map((page) => processPage(page)));
  }

  return persistBookGenerationStatus(bookId, allSuccess ? "completed" : "partial");
}
