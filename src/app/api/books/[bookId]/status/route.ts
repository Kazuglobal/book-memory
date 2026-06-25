import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { assertCanEditBook } from "@/lib/bookOwnership";
import { isValidId } from "@/lib/validation";
import { internalServerError } from "@/lib/apiSecurity";
import { buildGenerationStatusPayload } from "@/lib/generationStatus";
import { failStaleGenerationIfNeeded } from "@/lib/staleGeneration";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ bookId: string }> }
) {
  try {
    const { bookId } = await params;
    if (!isValidId(bookId)) {
      return NextResponse.json(
        { success: false, error: "無効なIDです" },
        { status: 400 }
      );
    }

    const book = await prisma.book.findUnique({
      where: { id: bookId },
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
      bookId,
      book.ownerTokenSalt
    );

    if (!canEdit) {
      return NextResponse.json(
        { success: false, error: "絵本が見つかりません" },
        { status: 404 }
      );
    }

    const markedStale = await failStaleGenerationIfNeeded(book);
    const effectiveStatus = markedStale ? "failed" : book.status;

    return NextResponse.json({
      success: true,
      data: buildGenerationStatusPayload({ ...book, status: effectiveStatus }),
    });
  } catch (error) {
    return internalServerError(error, "api.books.status.GET");
  }
}
