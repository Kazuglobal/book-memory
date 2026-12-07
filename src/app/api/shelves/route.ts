import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { apiErrorText } from "@/lib/apiErrors";
import { prisma } from "@/lib/prisma";
import { getLocaleFromRequest } from "@/lib/requestLocale";
import { createShelfOwnerCookie } from "@/lib/shelfOwnership";
import {
  MAX_SHELF_GROUP_LENGTH,
  MAX_SHELF_GROUPS,
  deserializeShelfGroups,
  parseShelfGroupsInput,
  serializeShelfGroups,
} from "@/lib/shelfGroups";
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
  const locale = getLocaleFromRequest(request);
  try {
    const sameOrigin = assertSameOriginRequest(request);
    if (!sameOrigin.ok) return sameOriginError(locale);

    const rateLimit = await checkShelfCreationRateLimit(getShelfCreationClientKey(request));
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { success: false, error: apiErrorText(locale, "shelf.tooManyCreations") },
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
        {
          success: false,
          error: apiErrorText(locale, "shelf.nameTooLong", {
            max: MAX_SHELF_NAME_LENGTH,
          }),
        },
        { status: 400 }
      );
    }

    const name = parseStringField(body.name, {
      maxLength: MAX_SHELF_NAME_LENGTH,
    }) ?? "";

    if (!name) {
      return NextResponse.json(
        { success: false, error: apiErrorText(locale, "shelf.nameRequired") },
        { status: 400 }
      );
    }

    const eventDateResult = parseDateOnlyField(body.eventDate);
    if (!eventDateResult.ok) {
      return NextResponse.json(
        { success: false, error: apiErrorText(locale, "shelf.invalidEventDate") },
        { status: 400 }
      );
    }

    const answerDeadlineResult = parseDateOnlyField(body.answerDeadline);
    if (!answerDeadlineResult.ok) {
      return NextResponse.json(
        { success: false, error: apiErrorText(locale, "shelf.invalidDeadline") },
        { status: 400 }
      );
    }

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

    const description = parseStringField(body.description, {
      maxLength: MAX_SHELF_DESCRIPTION_LENGTH,
    });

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
    const groupsJson = serializeShelfGroups(groupsResult.groups);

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
        ...(groupsJson ? { groupsJson } : {}),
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
          groups: deserializeShelfGroups(shelf.groupsJson),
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
    return internalServerError(error, "api.shelves.POST", locale);
  }
}
