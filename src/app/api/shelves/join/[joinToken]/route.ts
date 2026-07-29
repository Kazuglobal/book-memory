import { NextResponse } from "next/server";
import { apiErrorText } from "@/lib/apiErrors";
import { prisma } from "@/lib/prisma";
import { getLocaleFromRequest } from "@/lib/requestLocale";
import { isValidUuid } from "@/lib/validation";
import { internalServerError } from "@/lib/apiSecurity";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ joinToken: string }> }
) {
  const locale = getLocaleFromRequest(request);
  try {
    const { joinToken } = await params;
    if (!isValidUuid(joinToken)) {
      return NextResponse.json(
        { success: false, error: apiErrorText(locale, "shelf.notFound") },
        { status: 404 }
      );
    }

    const shelf = await prisma.shelf.findUnique({
      where: { joinToken },
    });

    if (!shelf) {
      return NextResponse.json(
        { success: false, error: apiErrorText(locale, "shelf.notFound") },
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
    return internalServerError(error, "api.shelves.join.GET", locale);
  }
}
