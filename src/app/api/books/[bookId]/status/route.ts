import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { assertCanEditBook } from "@/lib/bookOwnership";
import { isValidId } from "@/lib/validation";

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
        pages: {
          orderBy: { pageIndex: "asc" },
          select: { pageIndex: true, imageStatus: true },
        },
      },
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

    return NextResponse.json({
      success: true,
      data: {
        status: book.status,
        pages: book.pages,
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
