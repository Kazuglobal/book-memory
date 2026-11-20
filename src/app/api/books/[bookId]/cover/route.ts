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
import { handleOwnerImageChange } from "@/lib/bookImageRoutes";
import { replaceCoverImage, restoreCoverImage } from "@/lib/bookImageReplacement";
import {
  parseCoverImageStorageKey,
  parsePageImageStorageKey,
} from "@/lib/storage/storageKey";

const SIGNED_URL_TTL_SECONDS = 300;

function imageNotFound(locale: SupportedLocale = DEFAULT_LOCALE): NextResponse {
  return NextResponse.json(
    { success: false, error: apiErrorText(locale, "book.imageNotFound") },
    { status: 404 }
  );
}

/**
 * 専用表紙画像の配信。認可はページ画像ルートと同じ
 * （所有者クッキー、または生きている公開 ShareLink）。
 *
 * 既定はページ画像ルートと同様に署名 URL への 302（実バイトの転送を
 * ストレージ側の CDN に任せる）。3D本棚だけが `?stream=1` を付けて
 * 同一オリジンのバイト列を要求する。WebGL テクスチャはクロスオリジンへ
 * リダイレクトされると canvas が汚染され texImage2D が SecurityError に
 * なるため、そこだけは関数を通す必要がある。
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ bookId: string }> }
) {
  const locale = getLocaleFromRequest(request);
  try {
    const { bookId } = await params;

    if (!isValidId(bookId)) {
      return imageNotFound(locale);
    }

    const book = await prisma.book.findUnique({
      where: { id: bookId },
      select: {
        coverStorageKey: true,
        ownerTokenSalt: true,
        shareLinks: {
          where: { isPublic: true, expiresAt: { gt: new Date() } },
          take: 1,
          select: { id: true },
        },
        pages: {
          where: { pageIndex: 0 },
          take: 1,
          select: { id: true, imageStorageKey: true },
        },
      },
    });

    if (!book) {
      return imageNotFound(locale);
    }

    const isOwner = await assertCanEditBook(request, bookId, book.ownerTokenSalt);
    const hasLiveShare = book.shareLinks.length > 0;

    if (!isOwner && !hasLiveShare) {
      return imageNotFound(locale);
    }

    // 専用表紙がまだ無い（生成前・生成失敗・移行前の既存の絵本）場合は、
    // 従来どおり本文1ページ目の画像で代替する。
    const storageKey = book.coverStorageKey ?? book.pages[0]?.imageStorageKey ?? null;

    if (!storageKey) {
      return imageNotFound(locale);
    }
    const coverKey = parseCoverImageStorageKey(storageKey);
    const pageKey = parsePageImageStorageKey(storageKey);
    const firstPage = book.pages[0];
    const keyBelongsToBook =
      coverKey?.bookId === bookId ||
      (pageKey?.bookId === bookId && pageKey.pageId === firstPage?.id);
    if (!keyBelongsToBook) {
      return imageNotFound(locale);
    }

    if (!wantsSameOriginStream(request) && supportsSignedReadUrls()) {
      const signedUrl = await bookAssetStorage.createSignedReadUrl?.(
        storageKey,
        SIGNED_URL_TTL_SECONDS
      );

      if (signedUrl) {
        // 共有が取り消されたあとにキャッシュ済みのリダイレクトを
        // 使い回されないよう no-store。
        return NextResponse.redirect(signedUrl, {
          status: 302,
          headers: { "Cache-Control": "no-store" },
        });
      }
    }

    const image = await bookAssetStorage.readPageImage(storageKey);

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
    return internalServerError(error, "api.books.cover.GET", locale);
  }
}

/** 持ち主が、表紙を自分の写真（PNG）に替える。審査に通ったものだけ保存する。 */
export async function PUT(
  request: Request,
  { params }: { params: Promise<{ bookId: string }> }
) {
  const { bookId } = await params;
  return handleOwnerImageChange({
    request,
    bookId,
    logLabel: "api.books.cover.PUT",
    run: (bytes) => replaceCoverImage(bookId, bytes ?? new Uint8Array()),
  });
}

/** 持ち主が、表紙を AI の絵にもどす（アップロードした写真は消す）。 */
export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ bookId: string }> }
) {
  const { bookId } = await params;
  return handleOwnerImageChange({
    request,
    bookId,
    logLabel: "api.books.cover.DELETE",
    run: () => restoreCoverImage(bookId),
  });
}
