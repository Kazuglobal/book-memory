import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { assertCanEditBook } from "@/lib/bookOwnership";
import { isValidId } from "@/lib/validation";
import { BookTitleEditSchema } from "@/lib/schemas";
import { toBookResponse } from "@/lib/bookResponse";
import { bookAssetStorage } from "@/lib/storage";
import {
  assertSameOriginRequest,
  internalServerError,
  readJsonObject,
  sameOriginError,
} from "@/lib/apiSecurity";

export async function GET(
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
      bookId,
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
    return internalServerError(error, "api.books.book.GET");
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

    const book = await prisma.book.findUnique({
      where: { id: bookId },
    });

    if (!book) {
      return NextResponse.json(
        { success: false, error: "絵本が見つかりません" },
        { status: 404 }
      );
    }

    const canEdit = await assertCanEditBook(
      request,
      bookId,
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

    const body = await readJsonObject(request);
    const parsed = BookTitleEditSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: "タイトルが正しくありません" },
        { status: 400 }
      );
    }

    const updated = await prisma.book.update({
      where: { id: bookId },
      data: { title: parsed.data.title },
    });

    return NextResponse.json({ success: true, data: { title: updated.title } });
  } catch (error) {
    return internalServerError(error, "api.books.book.PATCH");
  }
}

export async function DELETE(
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

    const canEdit = await assertCanEditBook(
      request,
      bookId,
      book.ownerTokenSalt
    );

    if (!canEdit) {
      return NextResponse.json(
        { success: false, error: "絵本が見つかりません" },
        { status: 404 }
      );
    }

    await bookAssetStorage.deleteBookAssets(bookId);
    await prisma.book.delete({ where: { id: bookId } });

    return NextResponse.json({ success: true, data: { deleted: true } });
  } catch (error) {
    return internalServerError(error, "api.books.book.DELETE");
  }
}
