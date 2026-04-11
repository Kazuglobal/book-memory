import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { isValidUuid } from "@/lib/validation";

export async function GET(
  _request: Request,
  { params }: { params: { joinToken: string } }
) {
  try {
    if (!isValidUuid(params.joinToken)) {
      return NextResponse.json(
        { success: false, error: "本棚が見つかりません" },
        { status: 404 }
      );
    }

    const shelf = await prisma.shelf.findUnique({
      where: { joinToken: params.joinToken },
    });

    if (!shelf) {
      return NextResponse.json(
        { success: false, error: "本棚が見つかりません" },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      data: {
        shelf: {
          id: shelf.id,
          name: shelf.name,
          joinToken: shelf.joinToken,
        },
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
