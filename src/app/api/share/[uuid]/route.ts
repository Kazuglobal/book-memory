import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { toBookResponse } from "@/lib/bookResponse";
import { isValidUuid } from "@/lib/validation";

export async function GET(
  _request: Request,
  { params }: { params: { uuid: string } }
) {
  try {
    if (!isValidUuid(params.uuid)) {
      return NextResponse.json(
        { success: false, error: "共有リンクが見つかりません" },
        { status: 404 }
      );
    }

    const shareLink = await prisma.shareLink.findUnique({
      where: { uuid: params.uuid },
      include: {
        book: {
          include: {
            pages: { orderBy: { pageIndex: "asc" } },
          },
        },
      },
    });

    if (!shareLink) {
      return NextResponse.json(
        { success: false, error: "共有リンクが見つかりません" },
        { status: 404 }
      );
    }

    if (!shareLink.isPublic) {
      return NextResponse.json(
        { success: false, error: "この絵本は非公開に設定されています" },
        { status: 403 }
      );
    }

    if (new Date() > shareLink.expiresAt) {
      return NextResponse.json(
        { success: false, error: "この共有リンクは期限切れです" },
        { status: 410 }
      );
    }

    return NextResponse.json({
      success: true,
      data: {
        book: toBookResponse(shareLink.book),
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
