import { randomUUID } from "node:crypto";
import { after } from "next/server";
import { prisma } from "./prisma";
import { ILLUSTRATION_STYLES, SHARE_EXPIRY_DAYS } from "./constants";
import type { IllustrationStyle } from "./constants";
import { generateText } from "./geminiClient";
import { generateBookContent, moderateBookContent } from "./geminiText";
import {
  generateBookCoverImage,
  generateBookImages,
  readBookAnchorImage,
} from "./geminiImage";
import { buildBookCoverPrompt } from "./prompts";
import { handleGenerationFailure, retryRefundForFailedPayment } from "./refund";
import { isValidIllustrationStyle } from "./validation";
import {
  DEFAULT_LOCALE,
  pickText,
  type LocalizedText,
  type SupportedLocale,
} from "./i18n";
import type { TurnData } from "@/types";
import type { GenerationStatus } from "./geminiImage";
import {
  claimPaymentAndCreateBookD1,
  ensurePublicShareLinkD1,
  finalizeRegeneratedBookD1,
  isD1Runtime,
} from "./d1Atomic";

// 生成完了までの間 Book.title としてユーザーに見えるプレースホルダ。
// 単一文言なのでメッセージカタログではなくインラインで locale 分岐する。
const GENERATING_BOOK_TITLE: LocalizedText = {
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

// Audit M-5: shelf books are auto-published to everyone holding the shelf URL,
// so the generated text passes a moderation gate first. Fail closed — any
// moderation error keeps the book private to its owner (the purchase itself is
// unaffected; only the automatic shelf publication is skipped).
async function canPublishToShelf(
  bookId: string,
  content: BookTextContent | null,
  locale: SupportedLocale = DEFAULT_LOCALE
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
    const verdict =
      locale === DEFAULT_LOCALE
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

async function ensurePublicShareLink(bookId: string): Promise<void> {
  const createInput = buildPublicShareLinkCreateInput(bookId);
  if (isD1Runtime()) {
    await ensurePublicShareLinkD1(bookId, createInput.expiresAt);
    return;
  }

  const existing = await prisma.shareLink.findFirst({
    where: { bookId, isPublic: true },
    select: { id: true },
  });

  if (existing) {
    return;
  }

  await prisma.shareLink.create({
    data: createInput,
  });
}

async function markBookGenerationFailed(
  paymentId: string,
  bookId: string
): Promise<void> {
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

      const book = await tx.book.create({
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
}): Promise<void> {
  const {
    bookId,
    interviewId,
    shelfId = null,
    status,
    sourceBookId = null,
    content = null,
    locale = DEFAULT_LOCALE,
  } = params;

  if (status !== "completed" && status !== "partial") {
    return;
  }

  const publishToShelf = shelfId
    ? await canPublishToShelf(bookId, content, locale)
    : false;

  if (!sourceBookId) {
    if (!shelfId || !publishToShelf) {
      return;
    }

    await prisma.shelfBook.upsert(buildShelfBookUpsertInput(shelfId, bookId));
    await ensurePublicShareLink(bookId);
    return;
  }

  if (isD1Runtime()) {
    await finalizeRegeneratedBookD1({
      bookId,
      interviewId,
      sourceBookId,
      shelfId,
      publishToShelf,
      shareExpiresAt: buildPublicShareLinkCreateInput(bookId).expiresAt,
    });
    return;
  }

  await prisma.$transaction(async (tx) => {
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

    // 本文1ページ目の画像を視覚的参照として渡し、表紙だけ画風が浮くのを防ぐ。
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

    await prisma.book.update({
      where: { id: bookId },
      data: { coverStorageKey: saved.storageKey, coverStatus: "completed" },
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
    if (!claim.claimed) return claim.bookId;
    const bookId = claim.bookId;
    createdBookId = bookId;

    const shelfId = interview.shelfId ?? null;

    after(async () => {
      try {
        // ja（既定）は従来どおり 3 引数のまま呼ぶ: locale 省略時の挙動を
        // バイト単位で従来と同一に保つ（既存テストが 3 引数呼び出しを検証）。
        const bookContent =
          locale === DEFAULT_LOCALE
            ? await generateBookContent(turns, style, pageCount)
            : await generateBookContent(turns, style, pageCount, locale);

        await prisma.book.update({
          where: { id: bookId },
          data: { title: bookContent.title },
        });

        await prisma.page.createMany({
          data: bookContent.pages.map((page, index) => ({
            bookId,
            pageIndex: index,
            text: page.text,
            imageStatus: "pending",
          })),
        });

        const status = await generateBookImages(
          bookId,
          bookContent.pages.map((p, i) => ({
            pageIndex: i,
            imagePrompt: p.imagePrompt,
          })),
          {
            characterSheet: bookContent.characterSheet,
            styleModifier: ILLUSTRATION_STYLES[style].promptModifier,
          }
        );

        if (status === null) {
          // The stale-generation watchdog already claimed this book as
          // "failed" (and refunded the payment) while this run was still in
          // flight. Finalizing now would overwrite that with "completed" and
          // hand a refunded user a finished book — so stop here.
          return;
        }

        await finalizeGeneratedBook({
          bookId,
          interviewId: targetInterviewId,
          shelfId,
          status,
          sourceBookId: type === "regenerate" ? sourceBookId ?? null : null,
          content: {
            title: bookContent.title,
            pageTexts: bookContent.pages.map((page) => page.text),
          },
          // ja（既定）はプロパティごと省略し、従来と同一の呼び出し形状を保つ。
          ...(locale === DEFAULT_LOCALE ? {} : { locale }),
        });

        // 表紙生成は「絵本を確定して棚に載せたあと」。ここは追加の
        // Gemini 呼び出しが2回入るので、先に置くと決済済みの絵本が
        // 棚に出るまでの時間と、途中で落ちて未確定のまま終わる窓が
        // その分だけ広がる。表紙は無くても coverStatus と1ページ目の
        // フォールバックで成立する。
        await generateAndPersistBookCover({
          bookId,
          title: bookContent.title,
          characterSheet: bookContent.characterSheet,
          style,
          locale,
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
    } else {
      await handleGenerationFailure(paymentId);
    }
    return null;
  }
}
