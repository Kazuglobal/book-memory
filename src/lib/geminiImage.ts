import { Modality } from "@google/genai";
import { getClient, IMAGE_MODEL } from "./geminiClient";
import { consumeGeminiQuota } from "./geminiQuota";
import { prisma } from "./prisma";
import { bookAssetStorage } from "./storage";
import type { GeminiImageResult } from "@/types";

const MAX_RETRIES = 2;
const RETRY_DELAY_MS = 2000;
// Bounds how long a single image request can hang. Without this, a stalled
// request never throws, so the retry loop below never engages and the page
// stays stuck in "generating" forever.
const IMAGE_GENERATION_TIMEOUT_MS = 90_000;
const DEFAULT_IMAGE_CONCURRENCY = 3;
const MIN_IMAGE_CONCURRENCY = 1;
const MAX_IMAGE_CONCURRENCY = 4;

type ImagePromptInput = { pageIndex: number; imagePrompt: string };
type AnchoredImagePrompt = ImagePromptInput & { finalPrompt: string };
export type GenerationStatus = "completed" | "partial" | "failed";

export function getGeminiImageConcurrency(): number {
  const rawValue = process.env.GEMINI_IMAGE_CONCURRENCY?.trim();
  if (!rawValue) {
    return DEFAULT_IMAGE_CONCURRENCY;
  }

  const parsedValue = Number(rawValue);
  if (
    !Number.isInteger(parsedValue) ||
    parsedValue < MIN_IMAGE_CONCURRENCY ||
    parsedValue > MAX_IMAGE_CONCURRENCY
  ) {
    return DEFAULT_IMAGE_CONCURRENCY;
  }

  return parsedValue;
}

async function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function generateSingleImage(
  prompt: string,
  attempt: number = 1
): Promise<GeminiImageResult> {
  try {
    await consumeGeminiQuota();
    const ai = getClient();
    const response = await ai.models.generateContent({
      model: IMAGE_MODEL,
      contents: [{ parts: [{ text: prompt }] }],
      config: {
        responseModalities: [Modality.IMAGE, Modality.TEXT],
        abortSignal: AbortSignal.timeout(IMAGE_GENERATION_TIMEOUT_MS),
      },
    });

    const parts = response.candidates?.[0]?.content?.parts ?? [];

    for (const part of parts) {
      if (part.inlineData?.data) {
        return {
          success: true,
          imageBytes: Buffer.from(part.inlineData.data, "base64"),
          contentType: "image/png",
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
      return generateSingleImage(prompt, attempt + 1);
    }

    console.error("[geminiImage] All attempts failed to produce image bytes");
    return { success: false, error: errorMessage };
  }
}

// 施策3: 決済前の表紙プレビュー用に単発生成を公開する
// （リトライ・タイムアウト・クォータ消費は本編の画像生成と共通）。
export async function generatePreviewImage(
  prompt: string
): Promise<GeminiImageResult> {
  return generateSingleImage(prompt);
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

Keep consistent across all pages: recurring character silhouette, hairstyle, clothing,
color palette, signature accessories, body proportions, brushstroke texture, lighting direction,
and line weight. Do not introduce visible facial details if the prompts describe back views
or silhouettes.
This is page ${page.pageIndex + 1} of ${totalPages}.`,
    })),
  ];
}

/**
 * Transitions a book out of "generating" once image work finishes.
 *
 * Guarded with an atomic `updateMany` so a generation that finishes late
 * (after the stale-generation watchdog already claimed and refunded it)
 * cannot silently overwrite that "failed" state with "completed"/"partial" —
 * which would leave a refunded user holding a finished book. Returns null
 * when the transition didn't apply, signalling the caller to skip
 * finalization entirely.
 */
export async function persistBookGenerationStatus(
  bookId: string,
  status: GenerationStatus
): Promise<GenerationStatus | null> {
  const claimed = await prisma.book.updateMany({
    where: { id: bookId, status: "generating" },
    data: { status },
  });

  if (claimed.count === 0) {
    console.warn(
      `[geminiImage] Skipped status update for bookId=${bookId}; book left "generating" before completion (likely claimed by the stale-generation watchdog).`
    );
    return null;
  }

  return status;
}

export async function generateBookImages(
  bookId: string,
  pages: ImagePromptInput[]
): Promise<GenerationStatus | null> {
  const anchoredPages = buildAnchoredImagePrompts(pages);

  let allSuccess = true;

  const processPage = async (page: AnchoredImagePrompt) => {
    const pageRecord = await prisma.page.findFirst({
      where: { bookId, pageIndex: page.pageIndex },
      select: { id: true },
    });

    if (!pageRecord) {
      throw new Error(`Page not found for bookId=${bookId} pageIndex=${page.pageIndex}`);
    }

    await prisma.page.update({
      where: { id: pageRecord.id },
      data: { imageStatus: "generating" },
    });

    try {
      const result = await generateSingleImage(page.finalPrompt);

      if (result.success && result.imageBytes) {
        const savedImage = await bookAssetStorage.savePageImage({
          bookId,
          pageId: pageRecord.id,
          bytes: result.imageBytes,
          contentType: result.contentType ?? "image/png",
        });

        await prisma.page.update({
          where: { id: pageRecord.id },
          data: {
            imageStorageKey: savedImage.storageKey,
            imagePath: null,
            imageStatus: "completed",
          },
        });
        return;
      }
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      console.error(
        `[geminiImage] Failed to persist page asset for bookId=${bookId} pageId=${pageRecord.id}: ${errorMessage}`
      );
    }

    allSuccess = false;
    await prisma.page.update({
      where: { id: pageRecord.id },
      data: {
        imageStorageKey: null,
        imagePath: "/placeholder.svg",
        imageStatus: "failed",
      },
    });
  };

  const [anchorPage, ...remainingPages] = anchoredPages;
  const concurrency = getGeminiImageConcurrency();

  if (anchorPage) {
    await processPage(anchorPage);
  }

  const chunks: AnchoredImagePrompt[][] = [];
  for (let i = 0; i < remainingPages.length; i += concurrency) {
    chunks.push(remainingPages.slice(i, i + concurrency));
  }

  for (const chunk of chunks) {
    await Promise.all(chunk.map((page) => processPage(page)));
  }

  return persistBookGenerationStatus(bookId, allSuccess ? "completed" : "partial");
}
