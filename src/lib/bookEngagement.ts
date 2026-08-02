import "server-only";

import { createHmac } from "crypto";
import { prisma } from "@/lib/prisma";
import { getBookEngagementSecret } from "@/lib/appConfig";
import { apiErrorText } from "@/lib/apiErrors";
import { DEFAULT_LOCALE, type SupportedLocale } from "@/lib/i18n";

type PublicShareBookResult =
  | { ok: true; bookId: string }
  | { ok: false; status: 403 | 404 | 410; error: string };

type CommentLike = {
  id: string;
  displayName: string;
  body: string;
  createdAt: Date;
};

export function hashEngagementVisitorId(visitorId: string): string {
  return createHmac("sha256", getBookEngagementSecret())
    .update(visitorId)
    .digest("hex");
}

export async function findPublicShareBook(
  uuid: string,
  locale: SupportedLocale = DEFAULT_LOCALE
): Promise<PublicShareBookResult> {
  const shareLink = await prisma.shareLink.findUnique({
    where: { uuid },
    select: {
      isPublic: true,
      expiresAt: true,
      book: {
        select: { id: true },
      },
    },
  });

  if (!shareLink) {
    return {
      ok: false,
      status: 404,
      error: apiErrorText(locale, "share.notFound"),
    };
  }

  if (!shareLink.isPublic) {
    return {
      ok: false,
      status: 403,
      error: apiErrorText(locale, "share.bookPrivate"),
    };
  }

  if (new Date() > shareLink.expiresAt) {
    return {
      ok: false,
      status: 410,
      error: apiErrorText(locale, "share.linkExpired"),
    };
  }

  return { ok: true, bookId: shareLink.book.id };
}

export function toCommentResponse(comment: CommentLike) {
  return {
    id: comment.id,
    displayName: comment.displayName,
    body: comment.body,
    createdAt: comment.createdAt.toISOString(),
  };
}
