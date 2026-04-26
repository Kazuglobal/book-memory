import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  checkShelfCreationRateLimit,
  getShelfCreationClientKey,
} from "@/lib/rateLimit";
import {
  MAX_SHELF_NAME_LENGTH,
  internalServerError,
  parseStringField,
  readJsonObject,
} from "@/lib/apiSecurity";

export async function POST(request: Request) {
  try {
    const rateLimit = checkShelfCreationRateLimit(getShelfCreationClientKey(request));
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { success: false, error: "本棚を作成しすぎています。少し待ってから再度お試しください" },
        {
          status: 429,
          headers: {
            "Retry-After": String(rateLimit.retryAfterSeconds),
          },
        }
      );
    }

    const body = await readJsonObject(request);

    if (
      typeof body.name === "string" &&
      body.name.trim().length > MAX_SHELF_NAME_LENGTH
    ) {
      return NextResponse.json(
        { success: false, error: `本棚名は${MAX_SHELF_NAME_LENGTH}文字以内で入力してください` },
        { status: 400 }
      );
    }

    const name = parseStringField(body.name, {
      maxLength: MAX_SHELF_NAME_LENGTH,
    }) ?? "";

    if (!name) {
      return NextResponse.json(
        { success: false, error: "本棚名を入力してください" },
        { status: 400 }
      );
    }

    const shelf = await prisma.shelf.create({
      data: { name },
    });

    return NextResponse.json({
      success: true,
      data: {
        shelf: {
          id: shelf.id,
          name: shelf.name,
          joinToken: shelf.joinToken,
          shareUuid: shelf.shareUuid,
          createdAt: shelf.createdAt.toISOString(),
        },
      },
    });
  } catch (error) {
    return internalServerError(error, "api.shelves.POST");
  }
}
