import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { assertCanEditBook } from "@/lib/bookOwnership";
import { SHARE_EXPIRY_DAYS } from "@/lib/constants";
import { isValidId } from "@/lib/validation";

export async function POST(
  request: Request,
  { params }: { params: { bookId: string } }
) {
  try {
    if (!isValidId(params.bookId)) {
      return NextResponse.json(
        { success: false, error: "無効なIDです" },
        { status: 400 }
      );
    }

    const book = await prisma.book.findUnique({
      where: { id: params.bookId },
    });

    if (!book) {
      return NextResponse.json(
        { success: false, error: "絵本が見つかりません" },
        { status: 404 }
      );
    }

    const canEdit = await assertCanEditBook(request, params.bookId, book.ownerTokenSalt);
    if (!canEdit) {
      return NextResponse.json(
        { success: false, error: "この絵本を編集する権限がありません" },
        { status: 403 }
      );
    }

    // Check for existing share link
    const existing = await prisma.shareLink.findFirst({
      where: { bookId: params.bookId, isPublic: true },
    });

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
        bookId: params.bookId,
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
    const message = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json(
      { success: false, error: message },
      { status: 500 }
    );
  }
}

export async function PATCH(
  request: Request,
  { params }: { params: { bookId: string } }
) {
  try {
    if (!isValidId(params.bookId)) {
      return NextResponse.json(
        { success: false, error: "無効なIDです" },
        { status: 400 }
      );
    }

    const { isPublic } = (await request.json()) as { isPublic: boolean };

    const book = await prisma.book.findUnique({
      where: { id: params.bookId },
      select: { ownerTokenSalt: true },
    });

    if (!book) {
      return NextResponse.json(
        { success: false, error: "絵本が見つかりません" },
        { status: 404 }
      );
    }

    const canEdit = await assertCanEditBook(request, params.bookId, book.ownerTokenSalt);
    if (!canEdit) {
      return NextResponse.json(
        { success: false, error: "この絵本を編集する権限がありません" },
        { status: 403 }
      );
    }

    await prisma.shareLink.updateMany({
      where: { bookId: params.bookId },
      data: { isPublic },
    });

    return NextResponse.json({ success: true, data: { updated: true } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json(
      { success: false, error: message },
      { status: 500 }
    );
  }
}
