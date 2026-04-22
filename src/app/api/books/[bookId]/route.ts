import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { assertCanEditBook } from "@/lib/bookOwnership";
import { isValidId } from "@/lib/validation";
import { BookTitleEditSchema } from "@/lib/schemas";
import { toBookResponse } from "@/lib/bookResponse";
import { bookAssetStorage } from "@/lib/storage";

export async function GET(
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
      include: {
        pages: { orderBy: { pageIndex: "asc" } },
      },
    });

    if (!book || book.status === "failed") {
      return NextResponse.json(
        { success: false, error: "絵本が見つかりません" },
        { status: 404 }
      );
    }

    const canEdit = await assertCanEditBook(
      request,
      params.bookId,
      book.ownerTokenSalt
    );

    if (!canEdit) {
      return NextResponse.json(
        { success: false, error: "絵本が見つかりません" },
        { status: 404 }
      );
    }

    return NextResponse.json({ success: true, data: toBookResponse(book) });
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

    const book = await prisma.book.findUnique({
      where: { id: params.bookId },
    });

    if (!book) {
      return NextResponse.json(
        { success: false, error: "絵本が見つかりません" },
        { status: 404 }
      );
    }

    const canEdit = await assertCanEditBook(
      request,
      params.bookId,
      book.ownerTokenSalt
    );

    if (!canEdit) {
      return NextResponse.json(
        { success: false, error: "絵本が見つかりません" },
        { status: 404 }
      );
    }

    if (book.status !== "completed" && book.status !== "partial") {
      return NextResponse.json(
        { success: false, error: "生成中の絵本は編集できません" },
        { status: 400 }
      );
    }

    const body = await request.json();
    const parsed = BookTitleEditSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: "タイトルが正しくありません" },
        { status: 400 }
      );
    }

    const updated = await prisma.book.update({
      where: { id: params.bookId },
      data: { title: parsed.data.title },
    });

    return NextResponse.json({ success: true, data: { title: updated.title } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json(
      { success: false, error: message },
      { status: 500 }
    );
  }
}

export async function DELETE(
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

    const canEdit = await assertCanEditBook(
      request,
      params.bookId,
      book.ownerTokenSalt
    );

    if (!canEdit) {
      return NextResponse.json(
        { success: false, error: "絵本が見つかりません" },
        { status: 404 }
      );
    }

    await bookAssetStorage.deleteBookAssets(params.bookId);
    await prisma.book.delete({ where: { id: params.bookId } });

    return NextResponse.json({ success: true, data: { deleted: true } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json(
      { success: false, error: message },
      { status: 500 }
    );
  }
}
