import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { apiErrorText } from "@/lib/apiErrors";
import { assertCanEditBook } from "@/lib/bookOwnership";
import { getLocaleFromRequest } from "@/lib/requestLocale";
import { isValidId } from "@/lib/validation";
import { internalServerError } from "@/lib/apiSecurity";
import { buildGenerationStatusPayload } from "@/lib/generationStatus";
import {
  recoverStalledGeneration,
  type RecoveryOutcome,
} from "@/lib/generationRecovery";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ bookId: string }> }
) {
  const locale = getLocaleFromRequest(request);
  try {
    const { bookId } = await params;
    if (!isValidId(bookId)) {
      return NextResponse.json(
        { success: false, error: apiErrorText(locale, "common.invalidId") },
        { status: 400 }
      );
    }

    const book = await prisma.book.findUnique({
      where: { id: bookId },
      include: {
        pages: {
          orderBy: { pageIndex: "asc" },
          select: { pageIndex: true, imageStatus: true },
        },
      },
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

    // Lost queue chain: re-enqueued once, and failed + refunded only if that
    // recovery makes no progress (generationLiveness.ts). One action per poll.
    let recovery: RecoveryOutcome = "none";
    if (book.status === "generating") {
      try {
        recovery = await recoverStalledGeneration(book.id);
      } catch (error) {
        console.error("[ALERT][generation_recovery_failed] status", error);
      }
    }
    const markedStale = recovery === "failed";
    const effectiveStatus = markedStale ? "failed" : book.status;

    return NextResponse.json({
      success: true,
      data: buildGenerationStatusPayload({ ...book, status: effectiveStatus }),
    });
  } catch (error) {
    return internalServerError(error, "api.books.status.GET", locale);
  }
}
