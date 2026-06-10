import { randomUUID } from "node:crypto";
import { after } from "next/server";
import { prisma } from "./prisma";
import { SHARE_EXPIRY_DAYS } from "./constants";
import { generateBookContent } from "./geminiText";
import { generateBookImages } from "./geminiImage";
import { handleGenerationFailure } from "./refund";
import { isValidIllustrationStyle } from "./validation";
import type { TurnData } from "@/types";
import type { GenerationStatus } from "./geminiImage";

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
}): Promise<void> {
  const { bookId, interviewId, shelfId = null, status, sourceBookId = null } = params;

  if (status !== "completed" && status !== "partial") {
    return;
  }

  if (!sourceBookId) {
    if (!shelfId) {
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

    if (!shelfId) {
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
        title: "生成中の絵本",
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
        const bookContent = await generateBookContent(turns, style, pageCount);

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
          }))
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
