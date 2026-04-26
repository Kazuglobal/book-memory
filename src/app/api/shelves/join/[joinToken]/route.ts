import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { isValidUuid } from "@/lib/validation";
import { internalServerError } from "@/lib/apiSecurity";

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
    return internalServerError(error, "api.shelves.join.GET");
  }
}
