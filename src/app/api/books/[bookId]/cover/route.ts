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
import { buildPageImageStorageKey } from "@/lib/storage/storageKey";
import { COVER_FALLBACK_PAGE_QUERY, coverSource } from "@/lib/bookResponse";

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
        pages: COVER_FALLBACK_PAGE_QUERY,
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

    // 専用表紙が無い（無料のミニ絵本・表紙の生成失敗・移行前の絵本）場合は、
    // AI の絵が付いた最初のページの絵で代替する。ページの「いまの鍵」は使わず、生成の鍵を
    // 組み立てる（写真で上書きされない）。どの鍵もこの本のものになる。
    const firstPage = book.pages[0];
    const source = coverSource(bookId, book.coverStorageKey, firstPage);
    const storageKey =
      source === "dedicated"
        ? book.coverStorageKey
        : source === "firstPage" && firstPage
          ? buildPageImageStorageKey(bookId, firstPage.id)
          : null;

    if (!storageKey) {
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
