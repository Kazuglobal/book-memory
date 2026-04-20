import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { assertCanEditBook } from "@/lib/bookOwnership";
import { isValidId } from "@/lib/validation";
import { PageEditSchema } from "@/lib/schemas";
import { toPageResponse } from "@/lib/bookResponse";

export async function PATCH(
  request: Request,
  { params }: { params: { bookId: string; pageId: string } }
) {
  try {
    if (!isValidId(params.bookId) || !isValidId(params.pageId)) {
      return NextResponse.json(
        { success: false, error: "無効なIDです" },
        { status: 400 }
      );
    }

    const page = await prisma.page.findFirst({
      where: { id: params.pageId },
      include: { book: true },
    });

    if (!page || page.bookId !== params.bookId) {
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
      params.bookId,
      page.book.ownerTokenSalt
    );

    if (!canEdit) {
      return NextResponse.json(
        { success: false, error: "この絵本を編集する権限がありません" },
        { status: 403 }
      );
    }

    const body = await request.json();
    const parsed = PageEditSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: "入力内容が正しくありません" },
        { status: 400 }
      );
    }

    const { text } = parsed.data;
    const updatedPage = await prisma.page.update({
      where: { id: params.pageId },
      data: {
        text,
      },
    });

    return NextResponse.json({ success: true, data: toPageResponse(updatedPage) });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json(
      { success: false, error: message },
      { status: 500 }
    );
  }
}
