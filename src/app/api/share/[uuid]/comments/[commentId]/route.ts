import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { apiErrorText } from "@/lib/apiErrors";
import { getLocaleFromRequest } from "@/lib/requestLocale";
import {
  assertSameOriginRequest,
  internalServerError,
  sameOriginError,
} from "@/lib/apiSecurity";
import { canModerateBookComments } from "@/lib/shareCommentModeration";
import { isValidId, isValidUuid } from "@/lib/validation";

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ uuid: string; commentId: string }> }
) {
  const locale = getLocaleFromRequest(request);
  try {
    const sameOrigin = assertSameOriginRequest(request);
    if (!sameOrigin.ok) return sameOriginError(locale);

    const notFound = () =>
      NextResponse.json(
        { success: false, error: apiErrorText(locale, "share.commentNotFound") },
        { status: 404 }
      );

    const { uuid, commentId } = await params;
    if (!isValidUuid(uuid) || !isValidId(commentId)) return notFound();

    // Owners may clean up comments even after unpublishing the link, so this
    // resolves the book without findPublicShareBook's public/expiry checks.
    const shareLink = await prisma.shareLink.findUnique({
      where: { uuid },
      select: { bookId: true },
    });
    if (!shareLink) return notFound();

    // Non-owners get the same 404 as a missing comment: no existence oracle.
    if (!(await canModerateBookComments(request, shareLink.bookId))) {
      return notFound();
    }

    // Scoping by bookId keeps an owner of one book from deleting comments on
    // another book by guessing comment ids.
    const deleted = await prisma.bookComment.deleteMany({
      where: { id: commentId, bookId: shareLink.bookId },
    });
    if (deleted.count === 0) return notFound();

    const commentCount = await prisma.bookComment.count({
      where: { bookId: shareLink.bookId },
    });

    return NextResponse.json({
      success: true,
      data: { deletedId: commentId, commentCount },
    });
  } catch (error) {
    return internalServerError(error, "api.share.comments.DELETE", locale);
  }
}
