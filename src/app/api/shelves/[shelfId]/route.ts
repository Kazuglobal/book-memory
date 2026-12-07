import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { apiErrorText } from "@/lib/apiErrors";
import type { SupportedLocale } from "@/lib/i18n";
import { prisma } from "@/lib/prisma";
import { getLocaleFromRequest } from "@/lib/requestLocale";
import { assertCanManageShelf } from "@/lib/shelfOwnership";
import { isValidId } from "@/lib/validation";
import { getStripe } from "@/lib/stripe";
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
import { deleteShelfD1, isD1Runtime } from "@/lib/d1Atomic";
import {
  MAX_SHELF_GROUP_LENGTH,
  MAX_SHELF_GROUPS,
  deserializeShelfGroups,
  parseShelfGroupsInput,
  serializeShelfGroups,
} from "@/lib/shelfGroups";

// Audit M-6: shelf management for the owner (HMAC cookie issued at creation).
// PATCH  — rename the shelf and/or rotate the join token (invalidates old join URL)
// DELETE — delete the shelf (interviews are detached, shelf entries removed;
//          books themselves stay with their owners)

function notFoundResponse(locale: SupportedLocale) {
  return NextResponse.json(
    { success: false, error: apiErrorText(locale, "shelf.notFound") },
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
  const locale = getLocaleFromRequest(request);
  try {
    const { shelfId } = await params;
    const sameOrigin = assertSameOriginRequest(request);
    if (!sameOrigin.ok) return sameOriginError(locale);

    const shelf = await loadManagedShelf(request, shelfId);
    if (!shelf) return notFoundResponse(locale);

    const body = await readJsonObject(request);

    const wantsRename = body.name !== undefined;
    const wantsRotation = body.rotateJoinToken === true;
    const wantsEventDate = body.eventDate !== undefined;
    const wantsAnswerDeadline = body.answerDeadline !== undefined;
    const wantsDescription = body.description !== undefined;
    const wantsGroups = body.groups !== undefined;

    if (
      !wantsRename &&
      !wantsRotation &&
      !wantsEventDate &&
      !wantsAnswerDeadline &&
      !wantsDescription &&
      !wantsGroups
    ) {
      return NextResponse.json(
        { success: false, error: apiErrorText(locale, "shelf.noChangesSpecified") },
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
          {
            success: false,
            error: apiErrorText(locale, "shelf.nameTooLong", {
              max: MAX_SHELF_NAME_LENGTH,
            }),
          },
          { status: 400 }
        );
      }

      name = parseStringField(body.name, { maxLength: MAX_SHELF_NAME_LENGTH }) ?? "";
      if (!name) {
        return NextResponse.json(
          { success: false, error: apiErrorText(locale, "shelf.nameRequired") },
          { status: 400 }
        );
      }
    }

    let eventDate: Date | null | undefined;
    if (wantsEventDate) {
      const eventDateResult = parseDateOnlyField(body.eventDate);
      if (!eventDateResult.ok) {
        return NextResponse.json(
          { success: false, error: apiErrorText(locale, "shelf.invalidEventDate") },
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
          { success: false, error: apiErrorText(locale, "shelf.invalidDeadline") },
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
          {
            success: false,
            error: apiErrorText(locale, "shelf.descriptionTooLong", {
              max: MAX_SHELF_DESCRIPTION_LENGTH,
            }),
          },
          { status: 400 }
        );
      }
      description = parseStringField(body.description, {
        maxLength: MAX_SHELF_DESCRIPTION_LENGTH,
      });
    }

    let groupsJson: string | null | undefined;
    if (wantsGroups) {
      const groupsResult = parseShelfGroupsInput(body.groups);
      if (!groupsResult.ok) {
        const error =
          groupsResult.code === "tooMany"
            ? apiErrorText(locale, "shelf.tooManyGroups", { max: MAX_SHELF_GROUPS })
            : groupsResult.code === "tooLong"
              ? apiErrorText(locale, "shelf.groupNameTooLong", { max: MAX_SHELF_GROUP_LENGTH })
              : apiErrorText(locale, "shelf.invalidGroups");
        return NextResponse.json({ success: false, error }, { status: 400 });
      }
      groupsJson = serializeShelfGroups(groupsResult.groups);
    }

    const updated = await prisma.shelf.update({
      where: { id: shelfId },
      data: {
        ...(name !== undefined ? { name } : {}),
        ...(wantsRotation ? { joinToken: randomUUID() } : {}),
        ...(wantsEventDate ? { eventDate } : {}),
        ...(wantsAnswerDeadline ? { answerDeadline } : {}),
        ...(wantsDescription ? { description } : {}),
        ...(wantsGroups ? { groupsJson } : {}),
      },
      select: {
        id: true,
        name: true,
        eventDate: true,
        answerDeadline: true,
        description: true,
        groupsJson: true,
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
          groups: deserializeShelfGroups(updated.groupsJson),
          joinToken: updated.joinToken,
          shareUuid: updated.shareUuid,
        },
      },
    });
  } catch (error) {
    return internalServerError(error, "api.shelves.shelfId.PATCH", locale);
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ shelfId: string }> }
) {
  const locale = getLocaleFromRequest(request);
  try {
    const { shelfId } = await params;
    const sameOrigin = assertSameOriginRequest(request);
    if (!sameOrigin.ok) return sameOriginError(locale);

    const shelf = await loadManagedShelf(request, shelfId);
    if (!shelf) return notFoundResponse(locale);

    // Never infer Stripe's payment state from elapsed time. A checkout may have
    // completed just before expiry while its webhook is still being retried.
    // Only Stripe-confirmed expired sessions and already-failed rows are safe
    // to remove; everything else keeps the shelf locked against deletion.
    const packs = await prisma.shelfPack.findMany({
      where: { shelfId },
      select: { id: true, status: true, stripeSessionId: true },
    });

    const deletablePackIds: string[] = [];
    let hasBlockingPack = false;
    let stripe: ReturnType<typeof getStripe> | null = null;

    for (const pack of packs) {
      if (pack.status === "failed") {
        deletablePackIds.push(pack.id);
        continue;
      }

      if (pack.status !== "pending") {
        hasBlockingPack = true;
        break;
      }

      stripe ??= getStripe();
      const session = await stripe.checkout.sessions.retrieve(pack.stripeSessionId);
      if (session.status === "expired" && session.payment_status !== "paid") {
        deletablePackIds.push(pack.id);
        continue;
      }

      hasBlockingPack = true;
      break;
    }

    if (hasBlockingPack) {
      return NextResponse.json(
        {
          success: false,
          error: apiErrorText(locale, "shelf.deleteBlockedByPack"),
        },
        { status: 400 }
      );
    }

    if (isD1Runtime()) {
      await deleteShelfD1(shelfId, deletablePackIds);
    } else {
      await prisma.$transaction(async (tx) => {
        await tx.interview.updateMany({
          where: { shelfId },
          data: { shelfId: null, groupName: null },
        });
        await tx.shelfBook.deleteMany({ where: { shelfId } });
        // Delete only rows whose exact IDs were confirmed safe above. A pack
        // inserted after that check is deliberately left behind so its foreign
        // key makes shelf.delete fail and rolls this transaction back.
        await tx.shelfPack.deleteMany({
          where: { shelfId, id: { in: deletablePackIds }, status: { not: "paid" } },
        });
        await tx.shelf.delete({ where: { id: shelfId } });
      });
    }

    return NextResponse.json({ success: true, data: { deleted: true } });
  } catch (error) {
    return internalServerError(error, "api.shelves.shelfId.DELETE", locale);
  }
}
