import { randomUUID } from "node:crypto";
import { after } from "next/server";
import { prisma } from "./prisma";
import { ILLUSTRATION_STYLES, SHARE_EXPIRY_DAYS } from "./constants";
import { generateBookContent, moderateBookContent } from "./geminiText";
import { generateBookImages } from "./geminiImage";
import { handleGenerationFailure } from "./refund";
import { isValidIllustrationStyle } from "./validation";
import {
  DEFAULT_LOCALE,
  pickText,
  type LocalizedText,
  type SupportedLocale,
} from "./i18n";
import type { TurnData } from "@/types";
import type { GenerationStatus } from "./geminiImage";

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
  const existing = await prisma.shareLink.findFirst({
    where: { bookId, isPublic: true },
    select: { id: true },
  });

  if (existing) {
    return;
  }

  await prisma.shareLink.create({
    data: buildPublicShareLinkCreateInput(bookId),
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

  // Atomic idempotency guard: only one caller proceeds past this point
  const updated = await prisma.payment.updateMany({
    where: { id: paymentId, status: "pending" },
    data: {
      status: "paid",
      stripePaymentIntent: stripePaymentIntentId,
    },
  });

  if (updated.count === 0) {
    // Another process already claimed this payment — return existing bookId
    const existing = await prisma.payment.findUnique({ where: { id: paymentId } });
    return existing?.bookId ?? null;
  }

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
        await handleGenerationFailure(paymentId);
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
      await handleGenerationFailure(paymentId);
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
      await handleGenerationFailure(paymentId);
      return null;
    }

    const style = illustrationStyle;

    const book = await prisma.book.create({
      data: {
        interviewId: targetInterviewId,
        title: pickText(GENERATING_BOOK_TITLE, locale),
        authorName: targetAuthorName ?? null,
        ownerTokenSalt: randomUUID(),
        isLatest: type === "regenerate" ? false : true,
        illustrationStyle,
        status: "generating",
      },
    });
    createdBookId = book.id;

    await prisma.payment.update({
      where: { id: paymentId },
      data: { bookId: book.id },
    });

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
          where: { id: book.id },
          data: { title: bookContent.title },
        });

        await prisma.page.createMany({
          data: bookContent.pages.map((page, index) => ({
            bookId: book.id,
            pageIndex: index,
            text: page.text,
            imageStatus: "pending",
          })),
        });

        const status = await generateBookImages(
          book.id,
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
          bookId: book.id,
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
      } catch (error) {
        console.error("[PROCESS_PAYMENT] Background book generation failed:", error);
        await markBookGenerationFailed(paymentId, book.id);
      }
    });

    return book.id;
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
