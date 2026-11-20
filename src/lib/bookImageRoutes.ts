import "server-only";
import { NextResponse } from "next/server";
import { prisma } from "./prisma";
import { apiErrorText } from "./apiErrors";
import { assertCanEditBook } from "./bookOwnership";
import { getLocaleFromRequest } from "./requestLocale";
import { isValidId } from "./validation";
import { assertSameOriginRequest, internalServerError, sameOriginError } from "./apiSecurity";
import { BookPublicationError, bookPublicationErrorResponse } from "./bookPublication";
import { MAX_UPLOAD_BYTES } from "./pngUpload";
import { checkBookPublicationRateLimit } from "./rateLimit";
import type { ImageChange } from "./bookImageReplacement";
import type { SupportedLocale } from "./i18n";

// 写真のアップロード（PUT）と「AI の絵にもどす」（DELETE）の、ページ・表紙の 4 つのルートが
// 共有する入口。順番は固定: 同一オリジン → id の形 → 持ち主 →（PUT なら）回数の上限 →
// 本文の読み取り → 処理。回数の上限は本文を読む前に数える: 形の悪い写真を何度も送って
// 検査だけを走らせることも、同じ上限で止まる（本文の審査と同じ、本ごとに 5 分 10 回）。
// 持ち主でなければ、本があるかどうかを教えずに 404 を返す（ほかの編集 API と同じ）。

function notFound(locale: SupportedLocale): NextResponse {
  return NextResponse.json(
    { success: false, error: apiErrorText(locale, "book.notFound") },
    { status: 404 }
  );
}

/**
 * 本文を PNG として読む。大きさは Content-Length を信用せず、読みながら数える
 * （上限を超えたらそこで読むのをやめる）。
 */
export async function readPngBody(request: Request): Promise<Uint8Array> {
  const contentType = request.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
  if (contentType !== "image/png") {
    throw new BookPublicationError(400, "book.imageInvalid");
  }
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(declared) && declared > MAX_UPLOAD_BYTES) {
    throw new BookPublicationError(413, "book.imageTooLarge");
  }
  if (!request.body) {
    throw new BookPublicationError(400, "book.imageInvalid");
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_UPLOAD_BYTES) {
      await reader.cancel();
      throw new BookPublicationError(413, "book.imageTooLarge");
    }
    chunks.push(value);
  }
  if (total === 0) {
    throw new BookPublicationError(400, "book.imageInvalid");
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

interface OwnerImageRequest {
  request: Request;
  bookId: string;
  /** ページの絵なら、その id。表紙なら省く。 */
  pageId?: string;
  /** ログに出す名前（例: "api.books.cover.PUT"）。 */
  logLabel: string;
  /** 持ち主と確かめたあとに呼ぶ。PUT では bytes に本文（PNG）が入る。 */
  run(bytes: Uint8Array | null): Promise<ImageChange>;
}

export async function handleOwnerImageChange({
  request,
  bookId,
  pageId,
  logLabel,
  run,
}: OwnerImageRequest): Promise<NextResponse> {
  const locale = getLocaleFromRequest(request);
  try {
    if (!assertSameOriginRequest(request).ok) return sameOriginError(locale);

    if (!isValidId(bookId) || (pageId !== undefined && !isValidId(pageId))) {
      return NextResponse.json(
        { success: false, error: apiErrorText(locale, "common.invalidId") },
        { status: 400 }
      );
    }

    const book = await prisma.book.findUnique({
      where: { id: bookId },
      select: { ownerTokenSalt: true },
    });
    if (!book || !(await assertCanEditBook(request, bookId, book.ownerTokenSalt))) {
      return notFound(locale);
    }

    if (request.method === "PUT" && !(await checkBookPublicationRateLimit(bookId)).allowed) {
      throw new BookPublicationError(429, "book.tooManyReviews");
    }
    const bytes = request.method === "PUT" ? await readPngBody(request) : null;
    const change = await run(bytes);
    return NextResponse.json({ success: true, data: change });
  } catch (error) {
    if (error instanceof BookPublicationError) {
      return bookPublicationErrorResponse(error, locale) as NextResponse;
    }
    return internalServerError(error, logLabel, locale);
  }
}
