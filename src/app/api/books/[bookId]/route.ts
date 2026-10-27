import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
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
    // the queue job just stops). Once it finishes or fails, deleting is fine.
    if (book.status === "generating") {
      return NextResponse.json(
        { success: false, error: apiErrorText(locale, "book.deleteLockedWhileGenerating") },
        { status: 409 }
      );
    }

    await bookAssetStorage.deleteBookAssets(bookId);
    await prisma.book.delete({ where: { id: bookId } });
    await purgeInterviewPreview(book.interviewId);

    return NextResponse.json({ success: true, data: { deleted: true } });
  } catch (error) {
    return internalServerError(error, "api.books.book.DELETE", locale);
  }
}
