import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { FREE_PLAN_KEY } from "@/lib/constants";
import { apiErrorText } from "@/lib/apiErrors";
import { assertCanEditBook } from "@/lib/bookOwnership";
import { getLocaleFromRequest } from "@/lib/requestLocale";
import { isValidId } from "@/lib/validation";
import { BookTitleEditSchema } from "@/lib/schemas";
import { toBookResponse } from "@/lib/bookResponse";
import { bookAssetStorage } from "@/lib/storage";
import {
  assertSameOriginRequest,
  internalServerError,
  readJsonObject,
  sameOriginError,
} from "@/lib/apiSecurity";
import { purgeInterviewPreview } from "@/lib/interviewPreviewCleanup";
import {
  completePendingAssetDeletion,
  recordPendingAssetDeletionError,
} from "@/lib/pendingAssetDeletion";
import { deleteBookWithAssetDeletionOutbox } from "@/lib/pendingAssetDeletionAtomic";
import { editBookTitle, bookPublicationErrorResponse } from "@/lib/bookPublication";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ bookId: string }> }
) {
  const locale = getLocaleFromRequest(request);
  try {
    const { bookId } = await params;
    const sameOrigin = assertSameOriginRequest(request);
    if (!sameOrigin.ok) return sameOriginError(locale);

    if (!isValidId(bookId)) {
      return NextResponse.json(
        { success: false, error: apiErrorText(locale, "common.invalidId") },
        { status: 400 }
      );
    }

    const book = await prisma.book.findUnique({
      where: { id: bookId },
      include: {
        pages: { orderBy: { pageIndex: "asc" } },
      },
    });

    if (!book || book.status === "failed") {
      return NextResponse.json(
        { success: false, error: apiErrorText(locale, "book.notFound") },
        { status: 404 }
      );
    }

    const canEdit = await assertCanEditBook(
      request,
      bookId,
      book.ownerTokenSalt
    );

    if (!canEdit) {
      return NextResponse.json(
        { success: false, error: apiErrorText(locale, "book.notFound") },
        { status: 404 }
      );
    }

    return NextResponse.json({ success: true, data: toBookResponse(book) });
  } catch (error) {
    return internalServerError(error, "api.books.book.GET", locale);
  }
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ bookId: string }> }
) {
  const locale = getLocaleFromRequest(request);
  try {
    const { bookId } = await params;
    const sameOrigin = assertSameOriginRequest(request);
    if (!sameOrigin.ok) return sameOriginError(locale);

    if (!isValidId(bookId)) {
      return NextResponse.json(
        { success: false, error: apiErrorText(locale, "common.invalidId") },
        { status: 400 }
      );
    }

    const book = await prisma.book.findUnique({
      where: { id: bookId },
    });

    if (!book) {
      return NextResponse.json(
        { success: false, error: apiErrorText(locale, "book.notFound") },
        { status: 404 }
      );
    }

    const canEdit = await assertCanEditBook(
      request,
      bookId,
      book.ownerTokenSalt
    );

    if (!canEdit) {
      return NextResponse.json(
        { success: false, error: apiErrorText(locale, "book.notFound") },
        { status: 404 }
      );
    }

    if (book.status !== "completed" && book.status !== "partial") {
      return NextResponse.json(
        { success: false, error: apiErrorText(locale, "book.editLockedWhileGenerating") },
        { status: 400 }
      );
    }

    const body = await readJsonObject(request);
    const parsed = BookTitleEditSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: apiErrorText(locale, "book.invalidTitle") },
        { status: 400 }
      );
    }

    const updated = await editBookTitle(bookId, parsed.data.title, locale);

    return NextResponse.json({ success: true, data: { title: updated.title } });
  } catch (error) {
    const publicationError = bookPublicationErrorResponse(error, locale);
    if (publicationError) return publicationError;
    return internalServerError(error, "api.books.book.PATCH", locale);
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ bookId: string }> }
) {
  const locale = getLocaleFromRequest(request);
  try {
    const { bookId } = await params;
    const sameOrigin = assertSameOriginRequest(request);
    if (!sameOrigin.ok) return sameOriginError(locale);

    if (!isValidId(bookId)) {
      return NextResponse.json(
        { success: false, error: apiErrorText(locale, "common.invalidId") },
        { status: 400 }
      );
    }

    const book = await prisma.book.findUnique({
      where: { id: bookId },
    });

    if (!book) {
      return NextResponse.json(
        { success: false, error: apiErrorText(locale, "book.notFound") },
        { status: 404 }
      );
    }

    const canEdit = await assertCanEditBook(
      request,
      bookId,
      book.ownerTokenSalt
    );

    if (!canEdit) {
      return NextResponse.json(
        { success: false, error: apiErrorText(locale, "book.notFound") },
        { status: 404 }
      );
    }

    // Deleting mid-generation stranded the paid Payment (no book, no refund:
    // the queue job just stops).
    if (book.status === "generating") {
      return NextResponse.json(
        { success: false, error: apiErrorText(locale, "book.deleteLockedWhileGenerating") },
        { status: 409 }
      );
    }

    // A regeneration must replace the latest book when it finishes; deleting
    // that book meanwhile makes it fail, retry and be refunded.
    if (book.isLatest) {
      const regenerating = await prisma.book.findFirst({
        where: { interviewId: book.interviewId, isLatest: false, status: "generating" },
        select: { id: true },
      });
      if (regenerating) {
        return NextResponse.json(
          { success: false, error: apiErrorText(locale, "book.deleteLockedWhileRegenerating") },
          { status: 409 }
        );
      }
    }

    // Owners may delete a book at any time (privacy policy), including a
    // partial or failed one whose payment is still "paid" (either held for
    // review or caught in a crash before handleGenerationFailure ran). Check
    // read-only first, delete assets first (so storage failures leave the book
    // and refund state intact), then atomically mark refundReviewStatus="required"
    // and delete the Book row in the same DB transaction/D1 batch (RR3-05).
    const heldPayment =
      book.status === "partial" || book.status === "failed"
        ? await prisma.payment.findFirst({
            where: {
              bookId,
              status: "paid",
              // A free mini-book took no payment: nothing to review or refund.
              plan: { not: FREE_PLAN_KEY },
              refundReviewStatus: { not: "resolved" },
            },
            select: { id: true },
          })
        : null;

    await bookAssetStorage.deleteBookAssets(bookId);

    // Atomically mark refundReviewStatus="required" (if an unrefunded partial/
    // failed payment exists, RR3-05), delete the Book row, and record a
    // book_prefix sweep reservation in PendingAssetDeletion inside a single DB
    // transaction / D1 batch so a failed delete never flips refundReviewStatus
    // alone and a Worker stop or R2 failure during the second sweep can never
    // orphan concurrent photo uploads.
    await deleteBookWithAssetDeletionOutbox(bookId, heldPayment?.id ?? null);

    if (heldPayment) {
      if (book.status === "partial") {
        console.error(
          `[ALERT][partial_refund_review_book_deleted] paymentId=${heldPayment.id} bookId=${bookId}; ` +
            "the owner deleted a partial book whose refund is under review — review the payment by id " +
            "(docs/operations/refund-recovery-runbook.md)"
        );
      } else {
        console.error(
          `[ALERT][failed_book_unrefunded_deleted] paymentId=${heldPayment.id} bookId=${bookId}; ` +
            "the owner deleted a failed book whose payment is still paid — review and refund the payment by id " +
            "(docs/operations/refund-recovery-runbook.md)"
        );
      }
    }
    // Sweep the assets once more now that the row is gone. The owner can be
    // uploading a photo in another tab (lib/bookImageReplacement.ts): a photo
    // stored and attached between the first sweep and the row's deletion was
    // left in storage with nothing pointing at it. Every upload that manages
    // to attach does so while the row still exists, so it is in storage by
    // now; an upload that arrives later finds no row to attach to and removes
    // its own photo. The first sweep stays first: if storage is down, the row
    // survives and the owner can retry.
    try {
      await bookAssetStorage.deleteBookAssets(bookId);
      await completePendingAssetDeletion("book_prefix", bookId);
    } catch (error) {
      // The book is deleted either way; do not tell the owner it failed.
      // The book_prefix deletion reservation is already committed in D1 so the
      // watchdog cron will retry until storage confirms removal.
      console.error(
        `[ALERT][book_asset_sweep_failed] bookId=${bookId}; the book row is deleted but the second ` +
          "asset sweep failed — check storage for books/" + bookId + "/",
        error
      );
      await recordPendingAssetDeletionError("book_prefix", bookId, error);
    }
    await purgeInterviewPreview(book.interviewId);

    return NextResponse.json({ success: true, data: { deleted: true } });
  } catch (error) {
    return internalServerError(error, "api.books.book.DELETE", locale);
  }
}
