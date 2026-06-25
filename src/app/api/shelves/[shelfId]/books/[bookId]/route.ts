import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { assertCanManageShelf } from "@/lib/shelfOwnership";
import { isValidId } from "@/lib/validation";
import {
  assertSameOriginRequest,
  internalServerError,
  sameOriginError,
} from "@/lib/apiSecurity";

// Audit M-6: lets the shelf owner remove a single book from the shelf
// (e.g. an inappropriate or mistaken entry). Only the shelf listing is
// removed — the book itself and its share link stay with the book owner.

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ shelfId: string; bookId: string }> }
) {
  try {
    const { shelfId, bookId } = await params;
    const sameOrigin = assertSameOriginRequest(request);
    if (!sameOrigin.ok) return sameOriginError();

    if (!isValidId(shelfId) || !isValidId(bookId)) {
      return NextResponse.json(
        { success: false, error: "無効なIDです" },
        { status: 400 }
      );
    }

    const shelf = await prisma.shelf.findUnique({
      where: { id: shelfId },
      select: { id: true, ownerTokenSalt: true },
    });

    if (!shelf || !assertCanManageShelf(request, shelfId, shelf.ownerTokenSalt)) {
      return NextResponse.json(
        { success: false, error: "本棚が見つかりません" },
        { status: 404 }
      );
    }

    await prisma.shelfBook.deleteMany({
      where: { shelfId, bookId },
    });

    return NextResponse.json({ success: true, data: { removed: true } });
  } catch (error) {
    return internalServerError(error, "api.shelves.shelfId.books.DELETE");
  }
}
