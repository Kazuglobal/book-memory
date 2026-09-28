import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { apiErrorText } from "@/lib/apiErrors";
import { assertCanEditBook } from "@/lib/bookOwnership";
import { SHARE_EXPIRY_DAYS } from "@/lib/constants";
import { getLocaleFromRequest } from "@/lib/requestLocale";
import { isValidId } from "@/lib/validation";
import {
  assertSameOriginRequest,
  internalServerError,
  readJsonObject,
  sameOriginError,
} from "@/lib/apiSecurity";

// A-8: D1 の部分ユニーク index `ShareLink_bookId_public_key` は 1 冊につき公開
// リンクを 1 つまでに制限する。棚への自動公開は非公開リンクを残したまま公開
// リンクを追加しうるので、「全行を公開に」する更新は index 違反（500）になる。
// 公開にするときは、既存の公開リンクがあればそれを使い（配布済み URL を保つ）、
// なければ最新の 1 行だけを公開にする。
function findPublicShareLink(bookId: string) {
  return prisma.shareLink.findFirst({
    where: { bookId, isPublic: true },
    orderBy: { createdAt: "desc" },
  });
}

async function publishCanonicalShareLink(bookId: string) {
  const alreadyPublic = await findPublicShareLink(bookId);
  if (alreadyPublic) return alreadyPublic;

  const latest = await prisma.shareLink.findFirst({
    where: { bookId },
    orderBy: { createdAt: "desc" },
  });
  if (!latest) return null;

  try {
    return await prisma.shareLink.update({
      where: { id: latest.id },
      data: { isPublic: true },
    });
  } catch (error) {
    // 読んでから書くまでの間に、棚への自動公開（INSERT OR IGNORE）が別の公開
    // リンクを入れていれば index 違反になる。そのリンクが勝ったので、それを使う。
    // 公開リンクが見つからない失敗は本物のエラーとして投げ直す（10b-4）。
    const winner = await findPublicShareLink(bookId);
    if (winner) return winner;
    throw error;
  }
}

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

    // Reuse any existing share link (re-publish if it was set private)
    // instead of accumulating duplicate links per book.
    const existing = await publishCanonicalShareLink(bookId);

    if (existing) {
      return NextResponse.json({
        success: true,
        data: {
          uuid: existing.uuid,
          expiresAt: existing.expiresAt.toISOString(),
        },
      });
    }

    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + SHARE_EXPIRY_DAYS);

    const shareLink = await prisma.shareLink.create({
      data: {
        bookId,
        isPublic: true,
        expiresAt,
      },
    });

    return NextResponse.json({
      success: true,
      data: {
        uuid: shareLink.uuid,
        expiresAt: shareLink.expiresAt.toISOString(),
      },
    });
  } catch (error) {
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

    if (isPublic) {
      await publishCanonicalShareLink(bookId);
    } else {
      await prisma.shareLink.updateMany({
        where: { bookId },
        data: { isPublic: false },
      });
    }

    return NextResponse.json({ success: true, data: { updated: true } });
  } catch (error) {
    return internalServerError(error, "api.books.share.PATCH", locale);
  }
}
