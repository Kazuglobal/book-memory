import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { createShelfOwnerCookie } from "@/lib/shelfOwnership";
import {
  checkShelfCreationRateLimit,
  getShelfCreationClientKey,
} from "@/lib/rateLimit";
import {
  MAX_SHELF_NAME_LENGTH,
  assertSameOriginRequest,
  internalServerError,
  parseStringField,
  readJsonObject,
  sameOriginError,
} from "@/lib/apiSecurity";

export async function POST(request: Request) {
  try {
    const sameOrigin = assertSameOriginRequest(request);
    if (!sameOrigin.ok) return sameOriginError();

    const rateLimit = await checkShelfCreationRateLimit(getShelfCreationClientKey(request));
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

    const ownerTokenSalt = randomUUID();
    const shelf = await prisma.shelf.create({
      data: { name, ownerTokenSalt },
    });

    const response = NextResponse.json({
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

    const ownerCookie = createShelfOwnerCookie(shelf.id, ownerTokenSalt);
    response.cookies.set(ownerCookie.name, ownerCookie.value, ownerCookie.options);

    return response;
  } catch (error) {
    return internalServerError(error, "api.shelves.POST");
  }
}
