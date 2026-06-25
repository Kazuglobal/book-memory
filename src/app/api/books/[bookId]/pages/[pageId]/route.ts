import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { assertCanEditBook } from "@/lib/bookOwnership";
import { isValidId } from "@/lib/validation";
import { PageEditSchema } from "@/lib/schemas";
import { toPageResponse } from "@/lib/bookResponse";
import {
  assertSameOriginRequest,
  internalServerError,
  readJsonObject,
  sameOriginError,
} from "@/lib/apiSecurity";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ bookId: string; pageId: string }> }
) {
  try {
    const { bookId, pageId } = await params;
    const sameOrigin = assertSameOriginRequest(request);
    if (!sameOrigin.ok) return sameOriginError();

    if (!isValidId(bookId) || !isValidId(pageId)) {
      return NextResponse.json(
        { success: false, error: "無効なIDです" },
        { status: 400 }
      );
    }

    const page = await prisma.page.findFirst({
      where: { id: pageId },
      include: { book: true },
    });

    if (!page || page.bookId !== bookId) {
      return NextResponse.json(
        { success: false, error: "ページが見つかりません" },
        { status: 404 }
      );
    }

    if (page.book.status !== "completed" && page.book.status !== "partial") {
      return NextResponse.json(
        { success: false, error: "生成中の絵本は編集できません" },
        { status: 400 }
      );
    }

    const canEdit = await assertCanEditBook(
      request,
      bookId,
      page.book.ownerTokenSalt
    );

    if (!canEdit) {
      return NextResponse.json(
        { success: false, error: "絵本が見つかりません" },
        { status: 404 }
      );
    }

    const body = await readJsonObject(request);
    const parsed = PageEditSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: "入力内容が正しくありません" },
        { status: 400 }
      );
    }

    const { text } = parsed.data;
    const updatedPage = await prisma.page.update({
      where: { id: pageId },
      data: {
        text,
      },
    });

    return NextResponse.json({ success: true, data: toPageResponse(updatedPage) });
  } catch (error) {
    return internalServerError(error, "api.books.pages.PATCH");
  }
}
