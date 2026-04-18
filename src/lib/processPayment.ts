import { randomUUID } from "node:crypto";
import { prisma } from "./prisma";
import { PRICING_PLANS } from "./constants";
import { generateBookContent } from "./geminiText";
import { generateBookImages } from "./geminiImage";
import { handleGenerationFailure } from "./refund";
import type { TurnData } from "@/types";
import type { IllustrationStyle, PricingPlan } from "./constants";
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

    const style = illustrationStyle as IllustrationStyle;
    const planKey = plan as PricingPlan;
    const resolvedPageCount = PRICING_PLANS[planKey]?.pages ?? pageCount;

    const bookContent = await generateBookContent(turns, style, resolvedPageCount);

    const book = await prisma.book.create({
      data: {
        interviewId: targetInterviewId,
        title: bookContent.title,
        authorName: targetAuthorName ?? null,
        ownerTokenSalt: randomUUID(),
        isLatest: type === "regenerate" ? false : true,
        illustrationStyle,
        status: "generating",
        pages: {
          create: bookContent.pages.map((page, index) => ({
            pageIndex: index,
            text: page.text,
            narration: page.narration,
            imageStatus: "pending",
          })),
        },
      },
      include: { pages: true },
    });

    await prisma.payment.update({
      where: { id: paymentId },
      data: { bookId: book.id },
    });

    const shelfId = interview.shelfId ?? null;

    void (async () => {
      try {
        const status = await generateBookImages(
          book.id,
          bookContent.pages.map((p, i) => ({
            pageIndex: i,
            imagePrompt: p.imagePrompt,
          }))
        );

        await finalizeGeneratedBook({
          bookId: book.id,
          interviewId: targetInterviewId,
          shelfId,
          status,
          sourceBookId: type === "regenerate" ? sourceBookId ?? null : null,
        });
      } catch {
        await handleGenerationFailure(paymentId);
        // finalizeGeneratedBook が失敗した場合、book は status=completed/partial のまま
        // 残るため、failed に戻して payment との紐付けも解除する（best-effort）
        await Promise.allSettled([
          prisma.book.update({
            where: { id: book.id },
            data: { status: "failed" },
          }),
          prisma.payment.update({
            where: { id: paymentId },
            data: { bookId: null },
          }),
        ]);
      }
    })();

    return book.id;
  } catch (error) {
    console.error("[PROCESS_PAYMENT] Book generation failed:", error);
    await handleGenerationFailure(paymentId);
    return null;
  }
}
