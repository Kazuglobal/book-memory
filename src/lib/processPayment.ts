import { randomUUID } from "node:crypto";
import { after } from "next/server";
import { prisma } from "./prisma";
import { matchesBookContent } from "./bookContentGuard";
import {
  FREE_BOOK_PAGES,
  FREE_PLAN_KEY,
  ILLUSTRATION_STYLES,
  SHARE_EXPIRY_DAYS,
  isFreePlan,
} from "./constants";
import type { IllustrationStyle } from "./constants";
import { bookAssetStorage } from "./storage";
import { isUploadedAssetStorageKey } from "./storage/storageKey";
import { textMatchesLocale } from "./textLocale";
import { generateText } from "./geminiClient";
import { generateBookContent, moderateBookContent } from "./geminiText";
import {
  generateBookCoverImage,
  generateBookImages,
  readBookAnchorImage,
} from "./geminiImage";
import { buildBookCoverPrompt } from "./prompts";
import { BookContentSchema } from "./schemas";
import { handleGenerationFailure, retryRefundForFailedPayment } from "./refund";
import { isPartialRefundWithinLimit } from "./partialRefundPolicy";
import { isValidBookPageCount, isValidIllustrationStyle } from "./validation";
import {
  DEFAULT_LOCALE,
  isSupportedLocale,
  pickText,
  type LocalizedText,
  type SupportedLocale,
} from "./i18n";
import type { TurnData } from "@/types";
import type { GenerationStatus } from "./geminiImage";
import {
  type BookGenerationQueueJob,
  enqueueBookGenerationJob,
} from "./bookGenerationQueue";
import { purgeInterviewPreview } from "./interviewPreviewCleanup";
import {
  startGenerationKeepalive,
  touchGenerationHeartbeat,
} from "./generationLiveness";
import {
  claimPaymentAndCreateBookD1,
  finalizeGeneratedBookD1,
  finalizeRegeneratedBookD1,
  publishGeneratedBookD1,
  isD1Runtime,
  LatestBookConflictError,
} from "./d1Atomic";

// 生成完了までの間 Book.title としてユーザーに見えるプレースホルダ。
// 単一文言なのでメッセージカタログではなくインラインで locale 分岐する。
export const GENERATING_BOOK_TITLE: LocalizedText = {
  ja: "生成中の絵本",
  en: "Your book in progress",
};

function buildShelfBookUpsertInput(shelfId: string, bookId: string) {
  return {
    where: {
      shelfId_bookId: {
        shelfId,
        bookId,
      },
    },
    update: {},
    create: {
      shelfId,
      bookId,
    },
  };
}

function buildPublicShareLinkCreateInput(bookId: string) {
  const expiresAt = new Date();
  expiresAt.setDate(expiresAt.getDate() + SHARE_EXPIRY_DAYS);

  return {
    bookId,
    isPublic: true,
    expiresAt,
  };
}

type BookTextContent = {
  title: string;
  pageTexts: string[];
};

type GeneratedBookContent = {
  title: string;
  characterSheet?: string;
  pages: Array<{ text: string; imagePrompt: string }>;
};

// Audit M-5: shelf books are auto-published to everyone holding the shelf URL,
// so the generated text passes a moderation gate first. Fail closed — any
// moderation error keeps the book private to its owner (the purchase itself is
// unaffected; only the automatic shelf publication is skipped).
async function canPublishToShelf(
  bookId: string,
  content: BookTextContent | null,
  locale: SupportedLocale = DEFAULT_LOCALE,
  options?: { skipDailyQuota?: boolean }
): Promise<boolean> {
  try {
    if (!content) {
      console.error(
        `[ALERT][book_moderation_failed] Book ${bookId} has no text content to moderate; ` +
          `failing closed (not publishing to shelf).`
      );
      return false;
    }

    // ja（既定）は従来どおり 1 引数のまま呼ぶ: locale 省略時の挙動を
    // バイト単位で従来と同一に保つ（generateBookContent と同じパターン）。
    const verdict = options?.skipDailyQuota
      ? await moderateBookContent(content, locale, { skipDailyQuota: true })
      : locale === DEFAULT_LOCALE
        ? await moderateBookContent(content)
        : await moderateBookContent(content, locale);
    if (!verdict.allowed) {
      console.error(
        `[ALERT][book_moderation_blocked] Book ${bookId} was not auto-published to its shelf: ` +
          `${verdict.reason ?? "(no reason)"}. The book stays private to its owner.`
      );
      return false;
    }

    return true;
  } catch (error) {
    console.error(
      `[ALERT][book_moderation_failed] Book ${bookId} moderation errored; ` +
        `failing closed (not publishing to shelf).`,
      error
    );
    return false;
  }
}

export async function markBookGenerationFailed(
  paymentId: string,
  bookId: string
): Promise<void> {
  // Claim the failure only while the book is still generating. This prevents
  // a late duplicate queue delivery from refunding a payment after another
  // delivery has already finalized the book.
  const bookUpdateMany = (prisma.book as typeof prisma.book & {
    updateMany?: (args: unknown) => Promise<{ count: number }>;
  }).updateMany;
  if (typeof bookUpdateMany === "function") {
    const updated = await bookUpdateMany({
      where: { id: bookId, status: "generating" },
      data: { status: "failed" },
    });
    if (updated.count !== 1) {
      // A previous terminal-delivery attempt may have marked the book failed
      // while the payment claim itself was still paid. Re-enter the refund
      // path instead of acknowledging that queue message with captured funds.
      const failedBook = await prisma.book.findUnique({
        where: { id: bookId },
        select: { status: true },
      });
      if (failedBook?.status === "failed") {
        const payment = await prisma.payment.findUnique({
          where: { id: paymentId },
          select: { status: true },
        });
        if (payment?.status === "paid") {
          await handleGenerationFailure(paymentId);
          const afterFailure = await prisma.payment.findUnique({
            where: { id: paymentId },
            select: { status: true },
          });
          if (afterFailure?.status === "paid") {
            throw new Error(`Payment ${paymentId} remained paid after generation failure`);
          }
        }
      }
      return;
    }
    // Do not swallow this error on the production Queue path: the message
    // must remain retryable until the refund sweep can complete it.
    await handleGenerationFailure(paymentId);
    return;
  }

  // Local test/mocked Prisma clients may not expose updateMany; retain the
  // historical containment behavior for that non-D1 fallback only.
  const results = await Promise.allSettled([
    handleGenerationFailure(paymentId),
    prisma.book.update({
      where: { id: bookId },
      data: { status: "failed" },
    }),
  ]);
  for (const result of results) {
    if (result.status === "rejected") {
      console.error("[PROCESS_PAYMENT] Failed to mark generation failure:", result.reason);
    }
  }
}

type BookGenerationInput = {
  paymentId: string;
  bookId: string;
  interviewId: string;
  shelfId: string | null;
  sourceBookId: string | null;
  style: IllustrationStyle;
  plan?: string;
  pageCount: number;
  locale: SupportedLocale;
  turns: TurnData[];
  pageStart?: number;
  pageEnd?: number;
  precomputedContent?: GeneratedBookContent;
};

type ReusableFreeOpeningPage = {
  pageIndex: number;
  text: string;
  bytes: Uint8Array;
  contentType: "image/png";
};

function isFreeBookGeneration(plan: string | undefined, pageCount: number): boolean {
  return (plan !== undefined && isFreePlan(plan)) || pageCount === FREE_BOOK_PAGES;
}

/**
 * When upgrading a completed free 2-page mini-book in the same art style,
 * reuse its 2 generated illustrations verbatim so upgrading spends 0 extra
 * image API calls on pages 1-2 and keeps full visual continuity.
 * The free book's page text is kept verbatim, so it is reused only when it is
 * in the paid book's locale; otherwise every page is generated fresh.
 */
async function loadReusableFreeOpeningPages(
  sourceBookId: string,
  targetStyle: IllustrationStyle,
  targetLocale: SupportedLocale
): Promise<ReusableFreeOpeningPage[] | null> {
  if (
    typeof prisma.book?.findUnique !== "function" ||
    typeof bookAssetStorage?.readPageImage !== "function"
  ) {
    return null;
  }

  try {
    const sourceBook = await prisma.book.findUnique({
      where: { id: sourceBookId },
      select: {
        illustrationStyle: true,
        payment: { select: { plan: true } },
        pages: {
          orderBy: { pageIndex: "asc" },
          select: {
            pageIndex: true,
            text: true,
            imageStatus: true,
            imageStorageKey: true,
          },
        },
      },
    });

    if (
      !sourceBook ||
      sourceBook.payment?.plan !== FREE_PLAN_KEY ||
      sourceBook.illustrationStyle !== targetStyle ||
      sourceBook.pages.length !== FREE_BOOK_PAGES
    ) {
      return null;
    }

    const reusable: ReusableFreeOpeningPage[] = [];
    for (let index = 0; index < FREE_BOOK_PAGES; index += 1) {
      const page = sourceBook.pages[index];
      if (
        !page ||
        page.pageIndex !== index ||
        page.imageStatus !== "completed" ||
        !page.imageStorageKey ||
        isUploadedAssetStorageKey(page.imageStorageKey) ||
        !textMatchesLocale(page.text, targetLocale)
      ) {
        return null;
      }
      const image = await bookAssetStorage.readPageImage(page.imageStorageKey);
      if (!image?.bytes?.length) {
        return null;
      }
      reusable.push({
        pageIndex: index,
        text: page.text,
        bytes: image.bytes,
        contentType: image.contentType,
      });
    }

    return reusable;
  } catch (error) {
    console.warn(
      `[PROCESS_PAYMENT] Could not load reusable free pages from sourceBookId=${sourceBookId}; falling back to fresh generation`,
      error
    );
    return null;
  }
}

async function seedReusedOpeningImages(
  bookId: string,
  reusablePages: ReusableFreeOpeningPage[]
): Promise<void> {
  if (
    reusablePages.length === 0 ||
    typeof prisma.page?.findMany !== "function" ||
    typeof bookAssetStorage?.savePageImage !== "function"
  ) {
    return;
  }

  const targetPages = await prisma.page.findMany({
    where: {
      bookId,
      pageIndex: { in: reusablePages.map((page) => page.pageIndex) },
    },
    select: { id: true, pageIndex: true, imageStatus: true, imageStorageKey: true },
  });
  const byIndex = new Map(targetPages.map((page) => [page.pageIndex, page]));

  for (const source of reusablePages) {
    const target = byIndex.get(source.pageIndex);
    if (!target || (target.imageStatus === "completed" && target.imageStorageKey)) {
      continue;
    }
    try {
      const saved = await bookAssetStorage.savePageImage({
        bookId,
        pageId: target.id,
        bytes: source.bytes,
        contentType: source.contentType,
      });
      await prisma.page.update({
        where: { id: target.id },
        data: {
          imageStorageKey: saved.storageKey,
          imagePath: null,
          imageStatus: "completed",
        },
      });
    } catch (error) {
      console.warn(
        `[PROCESS_PAYMENT] Failed to copy reused image for bookId=${bookId} pageIndex=${source.pageIndex}; will regenerate`,
        error
      );
    }
  }
}

/**
 * Creates/updates the text pages and runs the image/finalization pipeline.
 *
 * The same function is used by local `after()` jobs and by the Cloudflare
 * Queue consumer. Queue deliveries are at-least-once, so existing completed
 * page assets are kept and only missing/failed pages are attempted again.
 */
async function generateBookFromInput(input: BookGenerationInput): Promise<void> {
  // Keep the book visibly alive for the whole delivery (text generation alone
  // can take minutes), so the watchdog never mistakes it for a lost chain.
  const stopKeepalive = await startGenerationKeepalive(input.bookId);
  try {
    await runBookGeneration(input);
  } finally {
    stopKeepalive();
  }
}

async function runBookGeneration(input: BookGenerationInput): Promise<void> {
  const {
    paymentId,
    bookId,
    interviewId,
    shelfId,
    sourceBookId,
    style,
    plan,
    pageCount,
    locale,
    turns,
    pageStart,
    pageEnd,
    precomputedContent,
  } = input;

  const isFree = isFreeBookGeneration(plan, pageCount);
  const reusableOpeningPages =
    (!precomputedContent || pageStart === 0) && !isFree && sourceBookId
      ? await loadReusableFreeOpeningPages(sourceBookId, style, locale)
      : null;

  const rawBookContent = precomputedContent
    ? precomputedContent
    : isFree
      ? await generateBookContent(turns, style, pageCount, locale, {
          skipDailyQuota: true,
        })
      : reusableOpeningPages
        ? await generateBookContent(turns, style, pageCount, locale, {
            existingOpeningPages: reusableOpeningPages.map(({ pageIndex, text }) => ({
              pageIndex,
              text,
            })),
          })
        : locale === DEFAULT_LOCALE
          ? await generateBookContent(turns, style, pageCount)
          : await generateBookContent(turns, style, pageCount, locale);

  // Keep the reused opening pages' text verbatim so the copied illustrations
  // always match the narrative on pages 1-2.
  let bookContent: GeneratedBookContent = reusableOpeningPages && !precomputedContent
    ? {
        ...rawBookContent,
        pages: rawBookContent.pages.map((page, index) => {
          const reused = reusableOpeningPages[index];
          return reused ? { ...page, text: reused.text } : page;
        }),
      }
    : rawBookContent;

  // Save the plan before creating page rows so a retry can reuse it even if
  // the first delivery stopped partway through setup. The first write wins.
  if (pageStart !== undefined && !precomputedContent) {
    const saved = await prisma.book.updateMany({
      where: { id: bookId, status: "generating", generationContentJson: null },
      data: { generationContentJson: JSON.stringify(bookContent) },
    });
    if (saved.count === 0) {
      const current = await prisma.book.findUnique({
        where: { id: bookId },
        select: { status: true, generationContentJson: true },
      });
      if (current?.status !== "generating") return;
      if (!current.generationContentJson) {
        throw new Error(`Missing generation content for queued book ${bookId}`);
      }
      bookContent = BookContentSchema.parse(JSON.parse(current.generationContentJson));
    }
  }

  await prisma.book.update({
    where: { id: bookId },
    data: { title: bookContent.title },
  });

  const existingPages =
    typeof prisma.page.findMany === "function"
      ? await prisma.page.findMany({
          where: { bookId },
          select: { id: true, pageIndex: true, text: true },
        })
      : [];
  const existingByIndex = new Map(
    existingPages.map((page) => [page.pageIndex, page])
  );
  const missingPages = bookContent.pages.filter(
    (_page, index) => !existingByIndex.has(index)
  );

  if (missingPages.length > 0) {
    await prisma.page.createMany({
      data: missingPages.map((page) => {
        const pageIndex = bookContent.pages.indexOf(page);
        return {
          bookId,
          pageIndex,
          text: page.text,
          imageStatus: "pending",
        };
      }),
    });
  }

  // A retry may have regenerated text while preserving image status. Keep the
  // page text in sync without resetting imageStorageKey/imageStatus.
  for (const [pageIndex, pageRecord] of existingByIndex) {
    const nextPage = bookContent.pages[pageIndex];
    if (nextPage && pageRecord.text !== nextPage.text) {
      await prisma.page.update({
        where: { id: pageRecord.id },
        data: { text: nextPage.text },
      });
    }
  }

  if (reusableOpeningPages?.every((page) => page.text === bookContent.pages[page.pageIndex]?.text)) {
    await seedReusedOpeningImages(bookId, reusableOpeningPages);
  }

  const isBoundedQueueChunk =
    pageStart !== undefined &&
    pageEnd !== undefined &&
    pageEnd < bookContent.pages.length;
  const status = await generateBookImages(
    bookId,
    bookContent.pages.map((page, pageIndex) => ({
      pageIndex,
      imagePrompt: page.imagePrompt,
    })),
    {
      characterSheet: bookContent.characterSheet,
      styleModifier: ILLUSTRATION_STYLES[style].promptModifier,
      ...(isBoundedQueueChunk ? { pageRange: { start: pageStart, end: pageEnd } } : {}),
      onPageSettled: () => touchGenerationHeartbeat(bookId),
      ...(isFree ? { skipDailyQuota: true } : {}),
      ...(pageStart !== undefined && pageEnd !== undefined
        ? { persistStatus: false }
        : {}),
    }
  );

  if (status === null) {
    // The stale-generation watchdog already claimed this book as failed.
    return;
  }

  if (isBoundedQueueChunk) {
    // The hand-off to the next chunk is itself a heartbeat, so the book's own
    // clock restarts even if the next delivery waits behind other books.
    await touchGenerationHeartbeat(bookId);
    const nextStart = pageEnd;
    const nextEnd = Math.min(nextStart + 3, bookContent.pages.length);
    await enqueueBookGenerationJob({
      type: "generate",
      paymentId,
      bookId,
      interviewId,
      shelfId,
      sourceBookId,
      illustrationStyle: style,
      ...(plan ? { plan } : {}),
      pageCount,
      locale,
      pageStart: nextStart,
      pageEnd: nextEnd,
    });
    return;
  }

  // A book whose illustrations are not all generated is incomplete and enters
  // the partial-refund policy. In bounded queue chunks `status`
  // only reflects the last chunk, so the page rows are the source of truth.
  const finalStatus: GenerationStatus =
    status === "completed" && (await hasIncompleteImages(bookId)) ? "partial" : status;

  if (finalStatus === "partial" && sourceBookId) {
    // A regenerate that did not fully illustrate is an incomplete replacement: the
    // original book stays the latest one (finalize would swap it out for a
    // worse book) and its payment follows the partial-refund review policy.
    await abandonPartialRegeneration(paymentId, bookId);
    return;
  }

  await finalizeGeneratedBook({
    bookId,
    interviewId,
    shelfId,
    status: finalStatus,
    sourceBookId,
    content: {
      title: bookContent.title,
      pageTexts: bookContent.pages.map((page) => page.text),
    },
    ...(locale === DEFAULT_LOCALE ? {} : { locale }),
    ...(isFree ? { skipDailyQuota: true } : {}),
    claimGenerationStatus: pageStart !== undefined && pageEnd !== undefined,
  });

  if (finalStatus !== status && pageStart === undefined) {
    // Outside the queue path finalize does not write the status (generateBookImages
    // already did), so record the downgrade before the refund refers to it.
    await prisma.book.updateMany({
      where: { id: bookId, status },
      data: { status: finalStatus },
    });
  }

  // Refund before the slow, best-effort cover step: a Worker that dies in between
  // would otherwise leave the payment "paid" until the daily sweep.
  // Free 2-page books took no payment and never enter the refund path.
  if (finalStatus === "partial" && !isFree) {
    await refundPartialBook(paymentId, bookId);
  }

  // Stamp the finish so the next queued book's wait never looks like an
  // idle queue (generationLiveness.ts).
  await touchGenerationHeartbeat(bookId, { finished: true }).catch((error: unknown) => {
    console.error(`[PROCESS_PAYMENT] finish heartbeat failed for bookId=${bookId}`, error);
  });

  // The free pre-payment preview is no longer needed once the book exists
  // (review 2026-09-02, P-2). Best effort, like the cover below.
  await purgeInterviewPreview(interviewId);

  // Free 2-page mini-books skip the dedicated cover image (page 1's illustration
  // is automatically used as the cover via resolveCoverImagePath) to keep free
  // API cost at strictly 2 images per user.
  if (isFree) {
    try {
      await prisma.book.update({
        where: { id: bookId },
        data: { coverStatus: "skipped" },
      });
    } catch (error) {
      console.error("[PROCESS_PAYMENT] Failed to mark free cover as skipped:", error);
    }
    return;
  }

  // Cover generation is best effort and never changes the book result.
  await generateAndPersistBookCover({
    bookId,
    title: bookContent.title,
    characterSheet: bookContent.characterSheet,
    style,
    locale,
  });
}

// Only pages that ended without an image count. A "generating" row can belong
// to an overlapping queue delivery that is about to complete it, and refunding
// a fully illustrated book because of that race would be wrong.
async function hasIncompleteImages(bookId: string): Promise<boolean> {
  const incomplete = await prisma.page.count({
    where: { bookId, imageStatus: { in: ["failed", "pending"] } },
  });
  return incomplete > 0;
}

/**
 * The reader keeps the (partial) book; only the payment is refunded — to
 * Stripe, or as a returned seat for shelf-pack payments. A failure here must
 * not fail the delivery (the book is already final): the payment stays "paid"
 * next to a partial book, which the daily refund sweep picks up.
 */
async function abandonPartialRegeneration(paymentId: string, bookId: string): Promise<void> {
  // Preserve a terminal partial state so queue redelivery cannot mistake a
  // held review for a full failure and bypass the partial-refund policy.
  // The original stays latest; this incomplete replacement is never promoted.
  await prisma.book.updateMany({ where: { id: bookId }, data: { status: "partial" } });
  await refundPartialBook(paymentId, bookId);
}

async function refundPartialBook(paymentId: string, bookId: string): Promise<void> {
  try {
    if (!(await isPartialRefundWithinLimit(paymentId))) {
      // RR3-05: Persist the held review on Payment itself so deleting the partial
      // book later cannot drop the payment out of the refund review queue.
      // A free mini-book also gets "no" from the policy (never auto-refund), but
      // it took no payment: it is never put under review, whoever calls this.
      await prisma.payment.updateMany({
        where: { id: paymentId, status: "paid", plan: { not: FREE_PLAN_KEY }, refundReviewStatus: "none" },
        data: { refundReviewStatus: "required" },
      });
      return;
    }
    await handleGenerationFailure(paymentId, { requireUnreviewed: true });
    console.warn(`[PARTIAL_REFUND] bookId=${bookId} paymentId=${paymentId} refund requested`);
  } catch (error) {
    console.error(
      `[ALERT][partial_refund_failed] bookId=${bookId} paymentId=${paymentId}; the refund sweep will retry`,
      error
    );
  }
}

// Pre-Plan-B paid books (4p light, 12p premium, 13-15p custom) may still be
// in-flight in the Cloudflare Queue across a rolling pricing cutover.
const LEGACY_QUEUE_PAGE_COUNTS = new Set([4, 12, 13, 14, 15]);

/** Runs one Cloudflare Queue delivery. The consumer handles retries. */
export async function processBookGenerationQueueJob(
  job: BookGenerationQueueJob
): Promise<void> {
  if (
    job.type !== "generate" ||
    typeof job.paymentId !== "string" ||
    typeof job.bookId !== "string" ||
    typeof job.interviewId !== "string" ||
    !job.paymentId ||
    !job.bookId ||
    !job.interviewId ||
    !isValidIllustrationStyle(job.illustrationStyle) ||
    !isSupportedLocale(job.locale) ||
    (!isValidBookPageCount(job.pageCount) &&
      !LEGACY_QUEUE_PAGE_COUNTS.has(job.pageCount)) ||
    (job.shelfId !== null && typeof job.shelfId !== "string") ||
    (job.sourceBookId !== null && typeof job.sourceBookId !== "string")
  ) {
    throw new Error("Invalid book generation queue payload");
  }

  const interview = await prisma.interview.findUnique({
    where: { id: job.interviewId },
    include: { turns: { orderBy: { turnIndex: "asc" } } },
  });
  if (!interview) {
    throw new Error(`Interview not found for queued book ${job.bookId}`);
  }

  const payment = await prisma.payment.findUnique({
    where: { id: job.paymentId },
    select: { status: true, bookId: true, plan: true },
  });
  if (!payment || payment.status !== "paid" || payment.bookId !== job.bookId) {
    // A refund/failed-generation claim wins over a duplicate queue delivery.
    return;
  }

  const book = await prisma.book.findUnique({
    where: { id: job.bookId },
    select: {
      id: true,
      status: true,
      title: true,
      generationContentJson: true,
      pages: {
        orderBy: { pageIndex: "asc" },
        select: { pageIndex: true, text: true },
      },
    },
  });
  if (!book || book.status !== "generating") {
    if (book?.status === "failed" && payment.status === "paid") {
      throw new Error(`Failed book ${job.bookId} still has a paid payment`);
    }
    // Duplicate delivery after finalization/refund is safely acknowledged.
    return;
  }

  const turns: TurnData[] = interview.turns.map((turn) => ({
    id: turn.id,
    turnIndex: turn.turnIndex,
    role: turn.role as "assistant" | "user",
    content: turn.content,
  }));

  const pageStart =
    job.pageStart === undefined ? 0 : Number.isInteger(job.pageStart) ? job.pageStart : -1;
  const pageEnd =
    job.pageEnd === undefined
      ? Math.min(3, job.pageCount)
      : Number.isInteger(job.pageEnd)
        ? job.pageEnd
        : -1;
  if (
    !Number.isInteger(job.pageCount) ||
    job.pageCount < 1 ||
    pageStart < 0 ||
    pageEnd <= pageStart ||
    pageEnd > job.pageCount
  ) {
    throw new Error("Invalid book generation queue page range");
  }

  // Preserve the same art direction, character design and scene prompts for
  // every delivery. Older queued books can still resume from their text rows.
  const precomputedContent = book.generationContentJson
    ? BookContentSchema.parse(JSON.parse(book.generationContentJson))
    : book.pages.length >= job.pageCount
      ? {
          title: book.title,
          pages: book.pages.slice(0, job.pageCount).map((page) => ({
            text: page.text,
            imagePrompt: page.text,
          })),
        }
      : undefined;

  await generateBookFromInput({
    paymentId: job.paymentId,
    bookId: job.bookId,
    interviewId: job.interviewId,
    shelfId: job.shelfId,
    sourceBookId: job.sourceBookId,
    style: job.illustrationStyle,
    plan: job.plan ?? payment.plan,
    pageCount: job.pageCount,
    locale: job.locale,
    turns,
    pageStart,
    pageEnd,
    precomputedContent,
  });
}

async function failPaymentPreparation(
  paymentId: string,
  stripePaymentIntentId: string | null
): Promise<void> {
  // Preparation failures happen before a Book can be created. Move directly
  // from pending to the recoverable refund state so there is never a committed
  // paid payment with bookId=NULL. The scheduled refund sweep can resume if the
  // Worker stops after this update and before the immediate retry completes.
  const claimed = await prisma.payment.updateMany({
    where: { id: paymentId, status: "pending" },
    data: {
      status: "paid_generation_failed",
      stripePaymentIntent: stripePaymentIntentId,
    },
  });
  if (claimed.count === 1) {
    await retryRefundForFailedPayment(paymentId);
  }
}

async function claimPaymentAndCreateBook(input: {
  paymentId: string;
  stripePaymentIntentId: string | null;
  interviewId: string;
  title: string;
  authorName: string | null;
  ownerTokenSalt: string;
  isLatest: boolean;
  illustrationStyle: string;
}): Promise<{ claimed: boolean; bookId: string }> {
  if (isD1Runtime()) {
    return claimPaymentAndCreateBookD1(input);
  }

  try {
    return await prisma.$transaction(async (tx) => {
      const updated = await tx.payment.updateMany({
        where: { id: input.paymentId, status: "pending", bookId: null },
        data: {
          status: "paid",
          stripePaymentIntent: input.stripePaymentIntentId,
        },
      });

      if (updated.count === 0) {
        const existing = await tx.payment.findUnique({ where: { id: input.paymentId } });
        if (existing?.bookId) return { claimed: false, bookId: existing.bookId };
        throw new Error("Payment claim failed without an existing linked book");
      }

      // Same rule as claimPaymentAndCreateBookD1: a new initial purchase
      // replaces a failed first book; any other latest book makes the create
      // below fail and the transaction roll back.
      if (input.isLatest) {
        await tx.book.updateMany({
          where: { interviewId: input.interviewId, isLatest: true, status: "failed" },
          data: { isLatest: false },
        });
      }

      let book: { id: string };
      try {
        book = await tx.book.create({
          data: {
            interviewId: input.interviewId,
            title: input.title,
            authorName: input.authorName,
            ownerTokenSalt: input.ownerTokenSalt,
            isLatest: input.isLatest,
            illustrationStyle: input.illustrationStyle,
            status: "generating",
          },
        });
      } catch (error) {
        if ((error as { code?: unknown }).code === "P2002") {
          throw new LatestBookConflictError(input.interviewId);
        }
        throw error;
      }
      await tx.payment.update({
        where: { id: input.paymentId },
        data: { bookId: book.id },
      });
      return { claimed: true, bookId: book.id };
    });
  } catch (error) {
    // A concurrent winner may have committed while this transaction was
    // waiting on the payment row. Return its linked book idempotently.
    const existing = await prisma.payment.findUnique({ where: { id: input.paymentId } });
    if (existing?.bookId) return { claimed: false, bookId: existing.bookId };
    throw error;
  }
}

export async function finalizeGeneratedBook(params: {
  bookId: string;
  interviewId: string;
  shelfId?: string | null;
  status: GenerationStatus;
  sourceBookId?: string | null;
  content?: BookTextContent | null;
  locale?: SupportedLocale;
  skipDailyQuota?: boolean;
  claimGenerationStatus?: boolean;
}): Promise<void> {
  const {
    bookId,
    interviewId,
    shelfId = null,
    status,
    sourceBookId = null,
    content = null,
    locale = DEFAULT_LOCALE,
    skipDailyQuota = false,
    claimGenerationStatus = false,
  } = params;

  if (status !== "completed" && status !== "partial") {
    return;
  }

  const publishToShelf = shelfId
    ? await canPublishToShelf(
        bookId,
        content,
        locale,
        skipDailyQuota ? { skipDailyQuota: true } : undefined
      )
    : false;

  if (!sourceBookId) {
    if (isD1Runtime() && claimGenerationStatus) {
      await finalizeGeneratedBookD1({
        bookId,
        shelfId,
        status,
        publishToShelf,
        reviewedContent: content,
        shareExpiresAt: buildPublicShareLinkCreateInput(bookId).expiresAt,
      });
      return;
    }

    if (!shelfId || !publishToShelf) {
      if (claimGenerationStatus) {
        await prisma.$transaction(async (tx) => {
          const claimed = await tx.book.updateMany({
            where: { id: bookId, status: "generating" },
            data: { status },
          });
          if (claimed.count !== 1) {
            throw new Error(`Book ${bookId} is no longer generating`);
          }
        });
      }
      return;
    }

    if (isD1Runtime()) {
      await publishGeneratedBookD1(bookId, shelfId, buildPublicShareLinkCreateInput(bookId).expiresAt, content);
      return;
    }

    await prisma.$transaction(async (tx) => {
      if (claimGenerationStatus) {
        const claimed = await tx.book.updateMany({
          where: { id: bookId, status: "generating" },
          data: { status },
        });
        if (claimed.count !== 1) {
          throw new Error(`Book ${bookId} is no longer generating`);
        }
      }
      const current = await tx.book.findUnique({
        where: { id: bookId },
        include: { pages: { orderBy: { pageIndex: "asc" } } },
      });
      if (!matchesBookContent(current, content)) return;
      await tx.shelfBook.upsert(buildShelfBookUpsertInput(shelfId, bookId));
      const existing = await tx.shareLink.findFirst({
        where: { bookId, isPublic: true },
        select: { id: true },
      });
      if (!existing) {
        await tx.shareLink.create({ data: buildPublicShareLinkCreateInput(bookId) });
      }
    });
    return;
  }

  if (isD1Runtime()) {
    await finalizeRegeneratedBookD1({
      bookId,
      interviewId,
      sourceBookId,
      shelfId,
      publishToShelf,
      reviewedContent: content,
      shareExpiresAt: buildPublicShareLinkCreateInput(bookId).expiresAt,
      ...(claimGenerationStatus ? { generationStatus: status } : {}),
    });
    return;
  }

  await prisma.$transaction(async (tx) => {
    if (claimGenerationStatus) {
      const claimed = await tx.book.updateMany({
        where: { id: bookId, status: "generating" },
        data: { status },
      });
      if (claimed.count !== 1) {
        throw new Error(`Book ${bookId} is no longer generating`);
      }
    }

    const currentLatest = await tx.book.findFirst({
      where: {
        interviewId,
        isLatest: true,
      },
      select: { id: true },
    });

    if (!currentLatest || currentLatest.id !== sourceBookId) {
      throw new Error("Latest book guard failed during regenerate finalization");
    }

    await tx.book.update({
      where: { id: sourceBookId },
      data: { isLatest: false },
    });
    await tx.book.update({
      where: { id: bookId },
      data: { isLatest: true },
    });

    if (!shelfId || !publishToShelf) {
      return;
    }

    const current = await tx.book.findUnique({ where: { id: bookId }, include: { pages: { orderBy: { pageIndex: "asc" } } } });
    if (!matchesBookContent(current, content)) return;

    const sourceShelfBook = await tx.shelfBook.findFirst({
      where: {
        shelfId,
        bookId: sourceBookId,
        book: { shareLinks: { some: { isPublic: true, expiresAt: { gt: new Date() } } } },
      },
      select: { id: true },
    });
    if (!sourceShelfBook) return;

    await tx.shelfBook.deleteMany({
      where: {
        shelfId,
        bookId: sourceBookId,
      },
    });
    await tx.shelfBook.upsert(buildShelfBookUpsertInput(shelfId, bookId));
    const existingShareLink = await tx.shareLink.findFirst({
      where: { bookId, isPublic: true },
      select: { id: true },
    });
    if (!existingShareLink) {
      await tx.shareLink.create({
        data: buildPublicShareLinkCreateInput(bookId),
      });
    }
  });
}

/**
 * 専用表紙（Book.coverStorageKey）を生成して保存する。
 *
 * 表紙は Page.pageIndex 0（本文1ページ目）とは別物で、確定したタイトルと
 * キャラクターシートから専用プロンプトを起こして1枚だけ生成する。
 * 表紙の失敗は絵本の失敗ではないため、この関数は決して例外を投げない
 * （投げると呼び出し元の catch が走り、返金パスに落ちてしまう）。
 */
async function generateAndPersistBookCover(params: {
  bookId: string;
  title: string;
  characterSheet?: string;
  style: IllustrationStyle;
  locale: SupportedLocale;
}): Promise<void> {
  const { bookId, title, characterSheet, style, locale } = params;

  try {
    await prisma.book.update({
      where: { id: bookId },
      data: { coverStatus: "generating" },
    });

    const coverPrompt = (
      await generateText(buildBookCoverPrompt(title, characterSheet, style, locale))
    ).trim();

    await prisma.book.update({
      where: { id: bookId },
      data: { coverPrompt },
    });

    // 最初の完成済み本文画像を参照にし、表紙の画風も本文に揃える。
    const referenceImage = await readBookAnchorImage(bookId);

    const saved = await generateBookCoverImage({
      bookId,
      coverPrompt,
      styleModifier: ILLUSTRATION_STYLES[style].promptModifier,
      characterSheet,
      referenceImage: referenceImage ?? undefined,
    });

    if (!saved) {
      throw new Error("Cover image generation produced no asset");
    }

    // The book is already readable while its cover is still being drawn, and
    // the owner may have put their own photo on the cover in the meantime.
    // Keep the photo: the generated cover is stored either way, and "back to
    // the AI picture" finds it there.
    // One conditional write, not read-then-write: a photo that lands between
    // the two would otherwise still be overwritten. (NOT alone skips NULL rows.)
    await prisma.book.updateMany({
      where: {
        id: bookId,
        OR: [
          { coverStorageKey: null },
          { NOT: { coverStorageKey: { startsWith: `books/${bookId}/uploads/` } } },
        ],
      },
      data: { coverStorageKey: saved.storageKey },
    });
    await prisma.book.update({
      where: { id: bookId },
      data: { coverStatus: "completed" },
    });
  } catch (error) {
    console.error("[PROCESS_PAYMENT] Book cover generation failed:", error);

    try {
      await prisma.book.update({
        where: { id: bookId },
        data: { coverStatus: "failed" },
      });
    } catch (updateError) {
      console.error(
        "[PROCESS_PAYMENT] Failed to mark cover generation as failed:",
        updateError
      );
    }
  }
}

/**
 * Atomically marks a payment as paid and generates the book.
 * Safe to call from both the Stripe webhook and the verify fallback —
 * the DB update is idempotent (only proceeds when status is "pending").
 *
 * Returns the bookId if a new book was created, or the existing bookId if
 * the payment was already processed.
 */
export async function processPaymentAndGenerateBook(params: {
  paymentId: string;
  stripePaymentIntentId: string | null;
  interviewId: string;
  illustrationStyle: string;
  plan: string;
  pageCount: number;
  type?: "initial" | "regenerate";
  sourceBookId?: string | null;
  locale?: SupportedLocale;
  /** Only generationRecovery.ts sets this, after claiming the re-enqueue. */
  requeueExisting?: boolean;
}): Promise<string | null> {
  const {
    paymentId,
    stripePaymentIntentId,
    interviewId,
    illustrationStyle,
    plan,
    pageCount,
    type = "initial",
    sourceBookId,
    locale = DEFAULT_LOCALE,
    requeueExisting = false,
  } = params;

  let createdBookId: string | null = null;

  try {
    let targetInterviewId = interviewId;
    let targetAuthorName: string | null | undefined;

    if (type === "regenerate" && sourceBookId) {
      const sourceBook = await prisma.book.findUnique({
        where: { id: sourceBookId },
        select: { id: true, interviewId: true, authorName: true },
      });

      if (!sourceBook) {
        await failPaymentPreparation(paymentId, stripePaymentIntentId);
        return null;
      }

      targetInterviewId = sourceBook.interviewId;
      targetAuthorName = sourceBook.authorName;
    }

    const interview = await prisma.interview.findUnique({
      where: { id: targetInterviewId },
      include: { turns: { orderBy: { turnIndex: "asc" } } },
    });

    if (!interview) {
      await failPaymentPreparation(paymentId, stripePaymentIntentId);
      return null;
    }

    if (targetAuthorName === undefined) {
      targetAuthorName = interview.authorName;
    }

    const turns: TurnData[] = interview.turns.map((t) => ({
      id: t.id,
      turnIndex: t.turnIndex,
      role: t.role as "assistant" | "user",
      content: t.content,
    }));

    if (!isValidIllustrationStyle(illustrationStyle)) {
      await failPaymentPreparation(paymentId, stripePaymentIntentId);
      return null;
    }

    const style = illustrationStyle;

    const claim = await claimPaymentAndCreateBook({
      paymentId,
      stripePaymentIntentId,
      interviewId: targetInterviewId,
      title: pickText(GENERATING_BOOK_TITLE, locale),
      authorName: targetAuthorName ?? null,
      ownerTokenSalt: randomUUID(),
      isLatest: type !== "regenerate",
      illustrationStyle,
    });
    if (!claim.claimed) {
      // Webhook/verify retries are idempotent and never re-enqueue on their
      // own. Recovery of a lost queue chain is decided centrally by
      // generationRecovery.ts, which claims the single re-enqueue per stall
      // episode and then calls us with requeueExisting.
      if (requeueExisting && isD1Runtime()) {
        // A failed recovery enqueue must not fall through to the outer catch:
        // that path refunds the payment while the book is still generating.
        // The watchdog fails + refunds cleanly if recovery never progresses.
        try {
          await enqueueBookGenerationJob({
            type: "generate",
            paymentId,
            bookId: claim.bookId,
            interviewId: targetInterviewId,
            shelfId: interview.shelfId ?? null,
            sourceBookId: type === "regenerate" ? sourceBookId ?? null : null,
            illustrationStyle: style,
            plan,
            pageCount,
            locale,
            pageStart: 0,
            pageEnd: Math.min(3, pageCount),
          });
          console.warn(
            `[GENERATION_RECOVERY] bookId=${claim.bookId} re-enqueued after the queue went idle`
          );
        } catch (error) {
          console.error(
            `[ALERT][generation_requeue_failed] bookId=${claim.bookId}`,
            error
          );
        }
      }
      return claim.bookId;
    }
    const bookId = claim.bookId;
    createdBookId = bookId;

    const shelfId = interview.shelfId ?? null;

    if (isD1Runtime()) {
      await enqueueBookGenerationJob({
        type: "generate",
        paymentId,
        bookId,
        interviewId: targetInterviewId,
        shelfId,
        sourceBookId: type === "regenerate" ? sourceBookId ?? null : null,
        illustrationStyle: style,
        plan,
        pageCount,
        locale,
        pageStart: 0,
        pageEnd: Math.min(3, pageCount),
      });
      return bookId;
    }

    after(async () => {
      try {
        await generateBookFromInput({
          paymentId,
          bookId,
          interviewId: targetInterviewId,
          shelfId,
          sourceBookId: type === "regenerate" ? sourceBookId ?? null : null,
          style,
          plan,
          pageCount,
          locale,
          turns,
        });
      } catch (error) {
        console.error("[PROCESS_PAYMENT] Background book generation failed:", error);
        await markBookGenerationFailed(paymentId, bookId);
      }
    });

    return bookId;
  } catch (error) {
    console.error("[PROCESS_PAYMENT] Book generation failed:", error);
    if (createdBookId) {
      await markBookGenerationFailed(paymentId, createdBookId);
    } else if (error instanceof LatestBookConflictError) {
      // Retrying can never create this book, and the Payment is still
      // `pending` (handleGenerationFailure only refunds `paid`), so it would
      // stay charged with nothing to show for it. Refund it now.
      await failPaymentPreparation(paymentId, stripePaymentIntentId);
    } else {
      // A free book has no webhook or verify call that would try again, and
      // handleGenerationFailure only claims `paid`: end a still-pending row
      // here, or it blocks every later order for this interview.
      if (plan === FREE_PLAN_KEY) await failPaymentPreparation(paymentId, null);
      await handleGenerationFailure(paymentId);
    }
    return null;
  }
}
