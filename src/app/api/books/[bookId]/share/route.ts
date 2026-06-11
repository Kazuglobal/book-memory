import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { assertCanEditBook } from "@/lib/bookOwnership";
import { SHARE_EXPIRY_DAYS } from "@/lib/constants";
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
  try {
    const { bookId } = await params;
    const sameOrigin = assertSameOriginRequest(request);
    if (!sameOrigin.ok) return sameOriginError();

    if (!isValidId(bookId)) {
      return NextResponse.json(
        { success: false, error: "無効なIDです" },
        { status: 400 }
      );
    }

    const book = await prisma.book.findUnique({
      where: { id: bookId },
    });

    if (!book) {
      return NextResponse.json(
        { success: false, error: "絵本が見つかりません" },
        { status: 404 }
      );
    }

    const canEdit = await assertCanEditBook(request, bookId, book.ownerTokenSalt);
    if (!canEdit) {
      return NextResponse.json(
        { success: false, error: "絵本が見つかりません" },
        { status: 404 }
      );
    }

    // Reuse any existing share link (re-publish if it was set private)
    // instead of accumulating duplicate links per book.
    const existing = await prisma.shareLink.findFirst({
      where: { bookId },
      orderBy: { createdAt: "desc" },
    });

    if (existing) {
      if (!existing.isPublic) {
        await prisma.shareLink.update({
          where: { id: existing.id },
          data: { isPublic: true },
        });
      }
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
    return internalServerError(error, "api.books.share.POST");
  }
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ bookId: string }> }
) {
  try {
    const { bookId } = await params;
    const sameOrigin = assertSameOriginRequest(request);
    if (!sameOrigin.ok) return sameOriginError();

    if (!isValidId(bookId)) {
      return NextResponse.json(
        { success: false, error: "無効なIDです" },
        { status: 400 }
      );
    }

    const body = await readJsonObject(request);
    const { isPublic } = body;

    if (typeof isPublic !== "boolean") {
      return NextResponse.json(
        { success: false, error: "公開設定が正しくありません" },
        { status: 400 }
      );
    }

    const book = await prisma.book.findUnique({
      where: { id: bookId },
      select: { ownerTokenSalt: true },
    });

    if (!book) {
      return NextResponse.json(
        { success: false, error: "絵本が見つかりません" },
        { status: 404 }
      );
    }

    const canEdit = await assertCanEditBook(request, bookId, book.ownerTokenSalt);
    if (!canEdit) {
      return NextResponse.json(
        { success: false, error: "絵本が見つかりません" },
        { status: 404 }
      );
    }

    await prisma.shareLink.updateMany({
      where: { bookId },
      data: { isPublic },
    });

    return NextResponse.json({ success: true, data: { updated: true } });
  } catch (error) {
    return internalServerError(error, "api.books.share.PATCH");
  }
}
