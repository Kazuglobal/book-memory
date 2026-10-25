import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { apiErrorText } from "@/lib/apiErrors";
import { assertCanEditBook } from "@/lib/bookOwnership";
import { getLocaleFromRequest } from "@/lib/requestLocale";
import { isValidId } from "@/lib/validation";
import { PageEditSchema } from "@/lib/schemas";
import { toPageResponse } from "@/lib/bookResponse";
import { editBookPage, bookPublicationErrorResponse } from "@/lib/bookPublication";
import {
  assertSameOriginRequest,
  internalServerError,
  readJsonObject,
  sameOriginError,
} from "@/lib/apiSecurity";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ bookId: string; pageId: string }> }
) {
  const locale = getLocaleFromRequest(request);
  try {
    const { bookId, pageId } = await params;
    const sameOrigin = assertSameOriginRequest(request);
    if (!sameOrigin.ok) return sameOriginError(locale);

    if (!isValidId(bookId) || !isValidId(pageId)) {
      return NextResponse.json(
        { success: false, error: apiErrorText(locale, "common.invalidId") },
        { status: 400 }
      );
    }

    const page = await prisma.page.findFirst({
      where: { id: pageId },
      include: { book: true },
    });

    if (!page || page.bookId !== bookId) {
      return NextResponse.json(
        { success: false, error: apiErrorText(locale, "book.pageNotFound") },
        { status: 404 }
      );
    }

    if (page.book.status !== "completed" && page.book.status !== "partial") {
      return NextResponse.json(
        { success: false, error: apiErrorText(locale, "book.editLockedWhileGenerating") },
        { status: 400 }
      );
    }

    const canEdit = await assertCanEditBook(
      request,
      bookId,
      page.book.ownerTokenSalt
    );

    if (!canEdit) {
      return NextResponse.json(
        { success: false, error: apiErrorText(locale, "book.notFound") },
        { status: 404 }
      );
    }

    const body = await readJsonObject(request);
    const parsed = PageEditSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: apiErrorText(locale, "common.invalidInput") },
        { status: 400 }
      );
    }

    const { text } = parsed.data;
    const updatedPage = await editBookPage(bookId, pageId, text, locale);

    return NextResponse.json({ success: true, data: toPageResponse(updatedPage) });
  } catch (error) {
    const publicationError = bookPublicationErrorResponse(error, locale);
    if (publicationError) return publicationError;
    return internalServerError(error, "api.books.pages.PATCH", locale);
  }
}
