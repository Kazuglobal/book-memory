import "server-only";

import { createHmac } from "crypto";
import { prisma } from "@/lib/prisma";
import { getBookEngagementSecret } from "@/lib/appConfig";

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
  uuid: string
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
    return { ok: false, status: 404, error: "共有リンクが見つかりません" };
  }

  if (!shareLink.isPublic) {
    return {
      ok: false,
      status: 403,
      error: "この絵本は非公開に設定されています",
    };
  }

  if (new Date() > shareLink.expiresAt) {
    return {
      ok: false,
      status: 410,
      error: "この共有リンクは期限切れです",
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
