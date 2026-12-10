import { NextResponse } from "next/server";
import { apiErrorText } from "@/lib/apiErrors";
import { assertSameOriginRequest, internalServerError, readJsonObject, sameOriginError } from "@/lib/apiSecurity";
import { assertCanEditBook } from "@/lib/bookOwnership";
import { bookProfileSchema, hasBookProfile } from "@/lib/bookProfile";
import { bookPublicationErrorResponse, editBookProfile } from "@/lib/bookPublication";
import { prisma } from "@/lib/prisma";
import { getLocaleFromRequest } from "@/lib/requestLocale";
import { isValidId } from "@/lib/validation";

export async function PATCH(request: Request, { params }: { params: Promise<{ bookId: string }> }) {
  const locale = getLocaleFromRequest(request);
  try {
    const { bookId } = await params;
    if (!assertSameOriginRequest(request).ok) return sameOriginError(locale);
    if (!isValidId(bookId)) {
      return NextResponse.json({ success: false, error: apiErrorText(locale, "common.invalidId") }, { status: 400 });
    }

    const book = await prisma.book.findUnique({ where: { id: bookId }, select: { ownerTokenSalt: true } });
    if (!book || !(await assertCanEditBook(request, bookId, book.ownerTokenSalt))) {
      return NextResponse.json({ success: false, error: apiErrorText(locale, "book.notFound") }, { status: 404 });
    }

    const parsed = bookProfileSchema.safeParse(await readJsonObject(request, 24 * 1024));
    if (!parsed.success) {
      return NextResponse.json({ success: false, error: apiErrorText(locale, "common.invalidInput") }, { status: 400 });
    }

    const profile = hasBookProfile(parsed.data) ? parsed.data : null;
    await editBookProfile(bookId, profile, locale);
    return NextResponse.json({ success: true, data: { profile } });
  } catch (error) {
    return bookPublicationErrorResponse(error, locale) ?? internalServerError(error, "api.books.profile.PATCH", locale);
  }
}
