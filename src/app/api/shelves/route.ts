import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { createShelfOwnerCookie } from "@/lib/shelfOwnership";
import {
  checkShelfCreationRateLimit,
  getShelfCreationClientKey,
} from "@/lib/rateLimit";
import {
  MAX_SHELF_DESCRIPTION_LENGTH,
  MAX_SHELF_NAME_LENGTH,
  assertSameOriginRequest,
  internalServerError,
  parseDateOnlyField,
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

    const eventDateResult = parseDateOnlyField(body.eventDate);
    if (!eventDateResult.ok) {
      return NextResponse.json(
        { success: false, error: "開催日の形式が正しくありません" },
        { status: 400 }
      );
    }

    const answerDeadlineResult = parseDateOnlyField(body.answerDeadline);
    if (!answerDeadlineResult.ok) {
      return NextResponse.json(
        { success: false, error: "回答締切の形式が正しくありません" },
        { status: 400 }
      );
    }

    if (
      typeof body.description === "string" &&
      body.description.trim().length > MAX_SHELF_DESCRIPTION_LENGTH
    ) {
      return NextResponse.json(
        { success: false, error: `メッセージは${MAX_SHELF_DESCRIPTION_LENGTH}文字以内で入力してください` },
        { status: 400 }
      );
    }

    const description = parseStringField(body.description, {
      maxLength: MAX_SHELF_DESCRIPTION_LENGTH,
    });

    const ownerTokenSalt = randomUUID();
    const shelf = await prisma.shelf.create({
      data: {
        name,
        ownerTokenSalt,
        ...(eventDateResult.value ? { eventDate: eventDateResult.value } : {}),
        ...(answerDeadlineResult.value
          ? { answerDeadline: answerDeadlineResult.value }
          : {}),
        ...(description ? { description } : {}),
      },
    });

    const response = NextResponse.json({
      success: true,
      data: {
        shelf: {
          id: shelf.id,
          name: shelf.name,
          eventDate: shelf.eventDate ? shelf.eventDate.toISOString() : null,
          answerDeadline: shelf.answerDeadline
            ? shelf.answerDeadline.toISOString()
            : null,
          description: shelf.description ?? null,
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
