import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { apiErrorText } from "@/lib/apiErrors";
import { assertCanEditBook } from "@/lib/bookOwnership";
import { isValidId } from "@/lib/validation";
import { DEFAULT_LOCALE, type SupportedLocale } from "@/lib/i18n";
import { getLocaleFromRequest } from "@/lib/requestLocale";
import { bookAssetStorage, supportsSignedReadUrls } from "@/lib/storage";
import { internalServerError } from "@/lib/apiSecurity";
import { wantsSameOriginStream } from "@/lib/imageDelivery";
import { parsePageImageStorageKey } from "@/lib/storage/storageKey";
import { handleOwnerImageChange } from "@/lib/bookImageRoutes";
import { replacePageImage, restorePageImage } from "@/lib/bookImageReplacement";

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
    const parsedStorageKey = parsePageImageStorageKey(page.imageStorageKey);
    if (
      !parsedStorageKey ||
      parsedStorageKey.bookId !== bookId ||
      parsedStorageKey.pageId !== pageId
    ) {
      return imageNotFound(locale);
    }

    const isOwner = await assertCanEditBook(request, bookId, page.book.ownerTokenSalt);
    const hasLiveShare = page.book.shareLinks.length > 0;

    if (!isOwner && !hasLiveShare) {
      return imageNotFound(locale);
    }

    // WebGL テクスチャとして読む場合だけリダイレクトを抑止する。
    // 署名付きURLは別オリジンなので、そのままだと canvas が汚染されて
    // texImage2D が SecurityError になり、3D本棚でページが真っ黒になる。
    // 自分のページからの読み込みに限る（判定は imageDelivery 側）。
    const wantsStream = wantsSameOriginStream(request);

    if (!wantsStream && supportsSignedReadUrls()) {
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
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    return internalServerError(error, "api.books.pages.image.GET", locale);
  }
}

/** 持ち主が、このページの絵を自分の写真（PNG）に替える。審査に通ったものだけ保存する。 */
export async function PUT(
  request: Request,
  { params }: { params: Promise<{ bookId: string; pageId: string }> }
) {
  const { bookId, pageId } = await params;
  return handleOwnerImageChange({
    request,
    bookId,
    pageId,
    logLabel: "api.books.pages.image.PUT",
    run: (bytes) => replacePageImage(bookId, pageId, bytes ?? new Uint8Array()),
  });
}

/** 持ち主が、このページを AI の絵にもどす（アップロードした写真は消す）。 */
export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ bookId: string; pageId: string }> }
) {
  const { bookId, pageId } = await params;
  return handleOwnerImageChange({
    request,
    bookId,
    pageId,
    logLabel: "api.books.pages.image.DELETE",
    run: () => restorePageImage(bookId, pageId),
  });
}
