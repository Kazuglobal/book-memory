import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { apiErrorText } from "@/lib/apiErrors";
import { assertCanEditBook } from "@/lib/bookOwnership";
import { setBookShareVisibility, bookPublicationErrorResponse } from "@/lib/bookPublication";
import { getLocaleFromRequest } from "@/lib/requestLocale";
import { isValidId } from "@/lib/validation";
import {
  assertSameOriginRequest,
  internalServerError,
  readJsonObject,
  sameOriginError,
} from "@/lib/apiSecurity";

export async function POST(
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

    const canEdit = await assertCanEditBook(request, bookId, book.ownerTokenSalt);
    if (!canEdit) {
      return NextResponse.json(
        { success: false, error: apiErrorText(locale, "book.notFound") },
        { status: 404 }
      );
    }

    const shareLink = await setBookShareVisibility(bookId, true, true, locale);
    if (!shareLink) throw new Error("Publication did not return a share link");

    return NextResponse.json({
      success: true,
      data: {
        uuid: shareLink.uuid,
        expiresAt: shareLink.expiresAt.toISOString(),
      },
    });
  } catch (error) {
    const publicationError = bookPublicationErrorResponse(error, locale);
    if (publicationError) return publicationError;
    return internalServerError(error, "api.books.share.POST", locale);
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

    const body = await readJsonObject(request);
    const { isPublic } = body;

    if (typeof isPublic !== "boolean") {
      return NextResponse.json(
        { success: false, error: apiErrorText(locale, "share.invalidVisibility") },
        { status: 400 }
      );
    }

    const book = await prisma.book.findUnique({
      where: { id: bookId },
      select: { ownerTokenSalt: true },
    });

    if (!book) {
      return NextResponse.json(
        { success: false, error: apiErrorText(locale, "book.notFound") },
        { status: 404 }
      );
    }

    const canEdit = await assertCanEditBook(request, bookId, book.ownerTokenSalt);
    if (!canEdit) {
      return NextResponse.json(
        { success: false, error: apiErrorText(locale, "book.notFound") },
        { status: 404 }
      );
    }

    await setBookShareVisibility(bookId, isPublic, false, locale);

    return NextResponse.json({ success: true, data: { updated: true } });
  } catch (error) {
    const publicationError = bookPublicationErrorResponse(error, locale);
    if (publicationError) return publicationError;
    return internalServerError(error, "api.books.share.PATCH", locale);
  }
}
