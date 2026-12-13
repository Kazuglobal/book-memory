import { Modality } from "@google/genai";
import { getImageClient, IMAGE_MODEL } from "./vertexImageClient.mjs";
import { getForcedImageFailurePages } from "./faultInjection";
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

// 画像一貫性オプション: characterSheet はテキスト生成時に固定したキャラ記述、
// styleModifier は選択スタイルの修飾子。両方をコード側で全ページへ機械的に
// 注入することで、LLMの「繰り返し忘れ」によるページ間のブレを排除する。
export type ImageConsistencyOptions = {
  characterSheet?: string;
  styleModifier?: string;
  /** Queue chunk jobs keep Book.status=generating until the final chunk. */
  persistStatus?: boolean;
  /** Restrict generation to this range while composing prompts from the whole book. */
  pageRange?: { start: number; end: number };
  /**
   * Called after each page settles (success or failure). The queue uses it as
   * a generation heartbeat (generationLiveness.ts). Errors are swallowed.
   */
  onPageSettled?: () => Promise<void>;
  /** Free 2-page books are metered by FreeBookDailyQuota instead of the paid call cap. */
  skipDailyQuota?: boolean;
};

const CONSISTENCY_RULES = `Use one visual treatment throughout this picture book. Preserve the chosen medium, edge treatment, texture, line weight, palette, contrast and color grading. Keep the same photographic treatment for photo styles and the same drawing or painting technique for illustration styles.
Only the scene changes: vary the location, action, framing and time of day while keeping those visual choices. If the scene wording suggests a different style or character design, follow the shared art direction and character sheet.
Recurring characters must keep the exact same hairstyle, hair color, body proportions, clothing items, clothing colors and accessories on every page.
Do not introduce visible facial features — show people from behind, as silhouettes, or at a distance.
Do not add any new recurring characters that are not in the character sheet.
Do not render text, captions, watermarks or speech bubbles.`;

const PAGE_COMPOSITION_RULES = `Compose this interior illustration on a landscape 4:3 canvas. Keep important subjects, especially heads and faces when visible, comfortably inside the frame with breathing room on all sides. Continue the setting into that space. Avoid tight crops or cutting off important details at an edge.`;

// 専用表紙の構図ルール。本文ページと同じ骨格に、表紙固有の制約だけを足す。
const COVER_COMPOSITION_RULES = `This image is the front cover of the picture book above, not one of its inner pages.
Use one single strong focal composition in a portrait 2:3 frame (taller than wide).
Leave calm, uncluttered negative space in the upper third of the frame for a title that will be overlaid later.
Do not render any text, letters, numbers, logos, captions or watermarks anywhere in the image.`;

// 参照画像アンカリング: 1ページ目の生成画像を後続ページのリクエストに同梱し、
// テキスト記述だけでは伝わらない画風・キャラの視覚的特徴を直接引き継がせる。
export type ReferenceImage = { bytes: Uint8Array; contentType: string };

const REFERENCE_IMAGE_INSTRUCTION = `Use the attached page as a visual reference for this picture book.
Match its medium, edge treatment, texture, palette, contrast and color grading, and the exact recurring character design (hairstyle, hair color, clothing items and colors, body proportions, accessories) in the new scene described below.
Do not copy the scene, composition or background of the reference image — only carry over its style and characters.`;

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
  options: {
    referenceImage?: ReferenceImage;
    skipDailyQuota?: boolean;
    aspectRatio?: "4:3";
  } = {},
  attempt: number = 1
): Promise<GeminiImageResult> {
  const { referenceImage, skipDailyQuota, aspectRatio } = options;
  try {
    if (!skipDailyQuota) {
      await consumeGeminiQuota();
    }
    const ai = getImageClient();
    const requestParts = referenceImage
      ? [
          {
            inlineData: {
              mimeType: referenceImage.contentType,
              data: Buffer.from(referenceImage.bytes).toString("base64"),
            },
          },
          { text: `${REFERENCE_IMAGE_INSTRUCTION}\n\n${prompt}` },
        ]
      : [{ text: prompt }];
    const response = await ai.models.generateContent({
      model: IMAGE_MODEL,
      contents: [{ role: "user", parts: requestParts }],
      config: {
        responseModalities: [Modality.IMAGE, Modality.TEXT],
        imageConfig: { aspectRatio, imageOutputOptions: { mimeType: "image/png" } },
        abortSignal: AbortSignal.timeout(IMAGE_GENERATION_TIMEOUT_MS),
      },
    });

    const parts = response.candidates?.[0]?.content?.parts ?? [];

    for (const part of parts) {
      if (!part.thought && part.inlineData?.data && part.inlineData.mimeType === "image/png") {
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
      return generateSingleImage(prompt, options, attempt + 1);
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
  pages: ImagePromptInput[],
  options: ImageConsistencyOptions = {}
): AnchoredImagePrompt[] {
  if (pages.length === 0) {
    return [];
  }

  const sortedPages = [...pages].sort((left, right) => left.pageIndex - right.pageIndex);
  const totalPages = sortedPages.length;
  const characterSheet = options.characterSheet?.trim();
  const styleModifier = options.styleModifier?.trim();

  // 構造化パス: 全ページ（1ページ目を含む）を同一の骨格で合成する。
  // スタイル → キャラシート → シーン → 一貫性ルール の順序を固定することで、
  // 画像モデルが最初に読むトークン列がページ間で一致し、画風・キャラのブレを抑える。
  if (characterSheet || styleModifier) {
    const [structuredAnchor] = sortedPages;
    const styleBlock = styleModifier
      ? `[Art style — apply identically on every page]\n${styleModifier}\n\n`
      : "";
    const characterBlock = characterSheet
      ? `[Recurring characters — same fixed design on every page]\n${characterSheet}\n\n`
      : "";

    return sortedPages.map((page) => {
      // characterSheet が得られなかった場合の保険: 後続ページに1ページ目の
      // シーン記述を参照として注入し、キャラ記述の完全欠落を防ぐ
      // （シーン専用プロンプトはトークン+短いタグしか持たないため）。
      const fallbackCharacterBlock =
        !characterSheet && page.pageIndex !== structuredAnchor.pageIndex
          ? `[Character reference — scene from page 1 of the same book, carry over the recurring figures]\n${structuredAnchor.imagePrompt}\n\n`
          : "";

      return {
        ...page,
        finalPrompt: `${styleBlock}${characterBlock}${fallbackCharacterBlock}[Scene — page ${page.pageIndex + 1} of ${totalPages} of the same picture book]
${page.imagePrompt}

[Consistency rules]
${CONSISTENCY_RULES}`,
      };
    });
  }

  // レガシーパス: options が一切渡されなかった場合のみ（本番の呼び出し元は常に
  // styleModifier を渡すため、実質テスト・後方互換用）。従来どおり
  // 1ページ目のプロンプトをスタイル参照として後続ページに注入する。
  const [anchorPage, ...remainingPages] = sortedPages;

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
  pages: ImagePromptInput[],
  options: ImageConsistencyOptions = {}
): Promise<GenerationStatus | null> {
  const anchoredPages = buildAnchoredImagePrompts(pages, options);

  // Queue deliveries may resume a partially generated book. Completed rows
  // with a storage key are authoritative and must not consume another Gemini
  // call; pending/failed rows are eligible for another attempt.
  const existingPages =
    typeof prisma.page.findMany === "function"
      ? await prisma.page.findMany({
          where: { bookId },
          select: { pageIndex: true, imageStatus: true, imageStorageKey: true },
        })
      : [];
  const completedPageIndices = new Set(
    existingPages
      .filter(
        (page) => page.imageStatus === "completed" && Boolean(page.imageStorageKey)
      )
      .map((page) => page.pageIndex)
  );

  let allSuccess = true;

  const processPage = async (
    page: AnchoredImagePrompt,
    referenceImage?: ReferenceImage
  ): Promise<ReferenceImage | null> => {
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
      if (getForcedImageFailurePages().has(page.pageIndex)) {
        throw new Error(`[FAULT_INJECTION] forced image failure for pageIndex=${page.pageIndex}`);
      }
      const result = await generateSingleImage(
        `${page.finalPrompt}\n\n[Page composition rules]\n${PAGE_COMPOSITION_RULES}`,
        { referenceImage, aspectRatio: "4:3", skipDailyQuota: options.skipDailyQuota }
      );

      if (result.success && result.imageBytes) {
        const contentType = result.contentType ?? "image/png";
        const savedImage = await bookAssetStorage.savePageImage({
          bookId,
          pageId: pageRecord.id,
          bytes: result.imageBytes,
          contentType,
        });

        await prisma.page.update({
          where: { id: pageRecord.id },
          data: {
            imageStorageKey: savedImage.storageKey,
            imagePath: null,
            imageStatus: "completed",
          },
        });
        return { bytes: result.imageBytes, contentType };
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
    return null;
  };

  const settlePage = async (
    page: AnchoredImagePrompt,
    referenceImage?: ReferenceImage
  ): Promise<ReferenceImage | null> => {
    try {
      return await processPage(page, referenceImage);
    } finally {
      await options.onPageSettled?.().catch((error: unknown) => {
        console.error(`[geminiImage] heartbeat failed for bookId=${bookId}`, error);
      });
    }
  };

  const { pageRange } = options;
  const pendingPages = anchoredPages.filter(({ pageIndex }) =>
    !completedPageIndices.has(pageIndex) &&
    (!pageRange || (pageIndex >= pageRange.start && pageIndex < pageRange.end))
  );
  const concurrency = getGeminiImageConcurrency();

  // Resume with the same opening illustration, including on the first request
  // of a later queue chunk. A new book establishes its reference on page one.
  let anchorReference = pendingPages.length && completedPageIndices.size
    ? (await readBookAnchorImage(bookId)) ?? undefined
    : undefined;
  const [firstPendingPage, ...remainingPages] = pendingPages;
  const pagesToProcess = firstPendingPage?.pageIndex === 0 ? remainingPages : pendingPages;
  if (firstPendingPage?.pageIndex === 0) {
    anchorReference = (await settlePage(firstPendingPage, anchorReference)) ?? anchorReference;
  }

  const chunks: AnchoredImagePrompt[][] = [];
  for (let i = 0; i < pagesToProcess.length; i += concurrency) {
    chunks.push(pagesToProcess.slice(i, i + concurrency));
  }

  for (const chunk of chunks) {
    await Promise.all(chunk.map((page) => settlePage(page, anchorReference)));
  }

  if (options.persistStatus === false) {
    return allSuccess ? "completed" : "partial";
  }

  return persistBookGenerationStatus(bookId, allSuccess ? "completed" : "partial");
}

export type BookCoverImageParams = {
  bookId: string;
  coverPrompt: string;
  styleModifier: string;
  characterSheet?: string;
  referenceImage?: ReferenceImage;
};

/**
 * 表紙用の最終プロンプトを、本文ページと同じブロック構造で組み立てる。
 * スタイル → キャラシート → 表紙シーン → 一貫性ルール の順序を揃えることで、
 * 表紙だけ画風・キャラが浮くのを防ぐ。
 */
export function buildBookCoverImagePrompt(
  params: Pick<BookCoverImageParams, "coverPrompt" | "styleModifier" | "characterSheet">
): string {
  const characterSheet = params.characterSheet?.trim();
  const styleModifier = params.styleModifier?.trim();

  const styleBlock = styleModifier
    ? `[Art style — apply identically on every page]\n${styleModifier}\n\n`
    : "";
  const characterBlock = characterSheet
    ? `[Recurring characters — same fixed design on every page]\n${characterSheet}\n\n`
    : "";

  return `${styleBlock}${characterBlock}[Scene — front cover of the same picture book]
${params.coverPrompt.trim()}

[Cover composition rules]
${COVER_COMPOSITION_RULES}

[Consistency rules]
${CONSISTENCY_RULES}`;
}

/**
 * 完成済みの本文画像のうち、ページ番号が最も小さいものを参照にする。
 */
export async function readBookAnchorImage(
  bookId: string
): Promise<ReferenceImage | null> {
  try {
    const page = await prisma.page.findFirst({
      where: { bookId, imageStatus: "completed", imageStorageKey: { not: null } },
      orderBy: { pageIndex: "asc" },
      select: { imageStorageKey: true },
    });

    if (!page?.imageStorageKey) {
      return null;
    }

    const image = await bookAssetStorage.readPageImage(page.imageStorageKey);
    return image ? { bytes: image.bytes, contentType: image.contentType } : null;
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    console.error(
      `[geminiImage] Failed to read anchor image for bookId=${bookId}: ${errorMessage}`
    );
    return null;
  }
}

/**
 * 専用表紙画像を1枚生成してストレージへ保存する。
 * 失敗しても絵本本体の生成は止めないため、例外は投げずに null を返す。
 */
export async function generateBookCoverImage(
  params: BookCoverImageParams
): Promise<{ storageKey: string } | null> {
  const finalPrompt = buildBookCoverImagePrompt(params);

  try {
    const result = await generateSingleImage(finalPrompt, { referenceImage: params.referenceImage });

    if (!result.success || !result.imageBytes) {
      console.error(
        `[geminiImage] Cover image generation failed for bookId=${params.bookId}: ${result.error ?? "no image bytes"}`
      );
      return null;
    }

    const saved = await bookAssetStorage.saveCoverImage({
      bookId: params.bookId,
      bytes: result.imageBytes,
      contentType: result.contentType ?? "image/png",
    });

    return { storageKey: saved.storageKey };
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    console.error(
      `[geminiImage] Failed to persist cover asset for bookId=${params.bookId}: ${errorMessage}`
    );
    return null;
  }
}
