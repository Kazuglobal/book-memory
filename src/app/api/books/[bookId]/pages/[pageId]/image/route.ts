import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { apiErrorText } from "@/lib/apiErrors";
import { assertCanEditBook } from "@/lib/bookOwnership";
import { isValidId } from "@/lib/validation";
import { DEFAULT_LOCALE, type SupportedLocale } from "@/lib/i18n";
import { getLocaleFromRequest } from "@/lib/requestLocale";
import { bookAssetStorage, supportsSignedReadUrls } from "@/lib/storage";
import { internalServerError } from "@/lib/apiSecurity";

const SIGNED_URL_TTL_SECONDS = 300;

function imageNotFound(locale: SupportedLocale = DEFAULT_LOCALE): NextResponse {
  return NextResponse.json(
    { success: false, error: apiErrorText(locale, "book.imageNotFound") },
    { status: 404 }
  );
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ bookId: string; pageId: string }> }
) {
  const locale = getLocaleFromRequest(request);
  try {
    const { bookId, pageId } = await params;

    if (!isValidId(bookId) || !isValidId(pageId)) {
      return imageNotFound(locale);
    }

    const page = await prisma.page.findUnique({
      where: { id: pageId },
      select: {
        bookId: true,
        imageStorageKey: true,
        book: {
          select: {
            ownerTokenSalt: true,
            shareLinks: {
              where: { isPublic: true, expiresAt: { gt: new Date() } },
              take: 1,
              select: { id: true },
            },
          },
        },
      },
    });

    if (!page || page.bookId !== bookId || !page.imageStorageKey) {
      return imageNotFound(locale);
    }

    const isOwner = await assertCanEditBook(request, bookId, page.book.ownerTokenSalt);
    const hasLiveShare = page.book.shareLinks.length > 0;

    if (!isOwner && !hasLiveShare) {
      return imageNotFound(locale);
    }

    if (supportsSignedReadUrls()) {
      const signedUrl = await bookAssetStorage.createSignedReadUrl?.(
        page.imageStorageKey,
        SIGNED_URL_TTL_SECONDS
      );

      if (signedUrl) {
        // no-store so a revoked share cannot keep reusing a cached redirect.
        return NextResponse.redirect(signedUrl, {
          status: 302,
          headers: { "Cache-Control": "no-store" },
        });
      }
    }

    const image = await bookAssetStorage.readPageImage(page.imageStorageKey);

    if (!image) {
      return imageNotFound(locale);
    }

    return new NextResponse(Buffer.from(image.bytes), {
      status: 200,
      headers: {
        "Content-Type": image.contentType,
        "Cache-Control": "private, max-age=300",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    return internalServerError(error, "api.books.pages.image.GET", locale);
  }
}
