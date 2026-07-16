import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { assertCanManageShelf } from "@/lib/shelfOwnership";
import { isValidId } from "@/lib/validation";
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

// Audit M-6: shelf management for the owner (HMAC cookie issued at creation).
// PATCH  — rename the shelf and/or rotate the join token (invalidates old join URL)
// DELETE — delete the shelf (interviews are detached, shelf entries removed;
//          books themselves stay with their owners)

function notFoundResponse() {
  return NextResponse.json(
    { success: false, error: "本棚が見つかりません" },
    { status: 404 }
  );
}

async function loadManagedShelf(request: Request, shelfId: string) {
  if (!isValidId(shelfId)) {
    return null;
  }

  const shelf = await prisma.shelf.findUnique({
    where: { id: shelfId },
    select: { id: true, ownerTokenSalt: true },
  });

  if (!shelf || !assertCanManageShelf(request, shelfId, shelf.ownerTokenSalt)) {
    return null;
  }

  return shelf;
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ shelfId: string }> }
) {
  try {
    const { shelfId } = await params;
    const sameOrigin = assertSameOriginRequest(request);
    if (!sameOrigin.ok) return sameOriginError();

    const shelf = await loadManagedShelf(request, shelfId);
    if (!shelf) return notFoundResponse();

    const body = await readJsonObject(request);

    const wantsRename = body.name !== undefined;
    const wantsRotation = body.rotateJoinToken === true;
    const wantsEventDate = body.eventDate !== undefined;
    const wantsAnswerDeadline = body.answerDeadline !== undefined;
    const wantsDescription = body.description !== undefined;

    if (
      !wantsRename &&
      !wantsRotation &&
      !wantsEventDate &&
      !wantsAnswerDeadline &&
      !wantsDescription
    ) {
      return NextResponse.json(
        { success: false, error: "変更内容が指定されていません" },
        { status: 400 }
      );
    }

    let name: string | undefined;
    if (wantsRename) {
      if (
        typeof body.name !== "string" ||
        body.name.trim().length > MAX_SHELF_NAME_LENGTH
      ) {
        return NextResponse.json(
          { success: false, error: `本棚名は${MAX_SHELF_NAME_LENGTH}文字以内で入力してください` },
          { status: 400 }
        );
      }

      name = parseStringField(body.name, { maxLength: MAX_SHELF_NAME_LENGTH }) ?? "";
      if (!name) {
        return NextResponse.json(
          { success: false, error: "本棚名を入力してください" },
          { status: 400 }
        );
      }
    }

    let eventDate: Date | null | undefined;
    if (wantsEventDate) {
      const eventDateResult = parseDateOnlyField(body.eventDate);
      if (!eventDateResult.ok) {
        return NextResponse.json(
          { success: false, error: "開催日の形式が正しくありません" },
          { status: 400 }
        );
      }
      eventDate = eventDateResult.value;
    }

    let answerDeadline: Date | null | undefined;
    if (wantsAnswerDeadline) {
      const answerDeadlineResult = parseDateOnlyField(body.answerDeadline);
      if (!answerDeadlineResult.ok) {
        return NextResponse.json(
          { success: false, error: "回答締切の形式が正しくありません" },
          { status: 400 }
        );
      }
      answerDeadline = answerDeadlineResult.value;
    }

    let description: string | null | undefined;
    if (wantsDescription) {
      if (
        typeof body.description === "string" &&
        body.description.trim().length > MAX_SHELF_DESCRIPTION_LENGTH
      ) {
        return NextResponse.json(
          { success: false, error: `メッセージは${MAX_SHELF_DESCRIPTION_LENGTH}文字以内で入力してください` },
          { status: 400 }
        );
      }
      description = parseStringField(body.description, {
        maxLength: MAX_SHELF_DESCRIPTION_LENGTH,
      });
    }

    const updated = await prisma.shelf.update({
      where: { id: shelfId },
      data: {
        ...(name !== undefined ? { name } : {}),
        ...(wantsRotation ? { joinToken: randomUUID() } : {}),
        ...(wantsEventDate ? { eventDate } : {}),
        ...(wantsAnswerDeadline ? { answerDeadline } : {}),
        ...(wantsDescription ? { description } : {}),
      },
      select: {
        id: true,
        name: true,
        eventDate: true,
        answerDeadline: true,
        description: true,
        joinToken: true,
        shareUuid: true,
      },
    });

    return NextResponse.json({
      success: true,
      data: {
        shelf: {
          id: updated.id,
          name: updated.name,
          eventDate: updated.eventDate ? updated.eventDate.toISOString() : null,
          answerDeadline: updated.answerDeadline
            ? updated.answerDeadline.toISOString()
            : null,
          description: updated.description,
          joinToken: updated.joinToken,
          shareUuid: updated.shareUuid,
        },
      },
    });
  } catch (error) {
    return internalServerError(error, "api.shelves.shelfId.PATCH");
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ shelfId: string }> }
) {
  try {
    const { shelfId } = await params;
    const sameOrigin = assertSameOriginRequest(request);
    if (!sameOrigin.ok) return sameOriginError();

    const shelf = await loadManagedShelf(request, shelfId);
    if (!shelf) return notFoundResponse();

    // Pending Checkout sessions remain payable until Stripe expires them.
    // Keep both pending and paid financial rows from being deleted so a
    // delayed webhook cannot acknowledge a charge with no entitlement row.
    const activePack = await prisma.shelfPack.findFirst({
      where: { shelfId, status: { in: ["pending", "paid"] } },
      select: { id: true },
    });

    if (activePack) {
      return NextResponse.json(
        {
          success: false,
          error: "決済処理中または購入済みのまとめ払いがある本棚は削除できません。決済完了後にサポートへお問い合わせください",
        },
        { status: 400 }
      );
    }

    await prisma.$transaction(async (tx) => {
      await tx.interview.updateMany({
        where: { shelfId },
        data: { shelfId: null },
      });
      await tx.shelfBook.deleteMany({ where: { shelfId } });
      await tx.shelfPack.deleteMany({ where: { shelfId } });
      await tx.shelf.delete({ where: { id: shelfId } });
    });

    return NextResponse.json({ success: true, data: { deleted: true } });
  } catch (error) {
    return internalServerError(error, "api.shelves.shelfId.DELETE");
  }
}
