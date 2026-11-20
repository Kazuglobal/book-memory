import "server-only";
import { prisma } from "./prisma";
import { bookAssetStorage } from "./storage";
import {
  buildCoverImageStorageKey,
  buildPageImageStorageKey,
  isUploadedAssetStorageKey,
} from "./storage/storageKey";
import { moderateUploadedImage } from "./geminiText";
import { BookPublicationError } from "./bookPublication";
import { resolveCoverImagePath, resolveImagePath } from "./bookResponse";
import { PngUploadError, sanitizePngUpload } from "./pngUpload";

// 持ち主が、AI の絵や表紙を自分の写真に替える・元に戻す（2026-11-19）。
//
// - 写真は AI の絵とは別の鍵（books/{bookId}/uploads/…）に置き、DB の鍵だけを差し替える。
//   AI の絵は消さないので「もどす」で戻せる。
// - 保存の前に必ず審査する（公開・非公開を問わない）。あとで本を公開するときに画像を審査し
//   直さずに済む。審査が使えない・不可のときは保存しない（fail-closed）。
// - Page.imageStatus には触らない。この列は「AI の生成がどう終わったか」の記録で、一部だけ
//   生成できた本の返金の審査（refundSweep・list-stuck-refunds）が failed のページを数えている。
//   写真を入れたら completed にする、とすると、審査待ちの返金が一覧から消える。
// - 呼び出し元（lib/bookImageRoutes.ts）が、同一オリジン・持ち主・回数の上限を先に確かめる。

export interface ImageChange {
  /** 表示に使う URL（アクセス検査つきの配信ルート）。絵が無ければ null。 */
  imagePath: string | null;
  /** いま出ているのが持ち主の写真か。 */
  uploaded: boolean;
}

function finishedOrThrow(status: string): void {
  if (status !== "completed" && status !== "partial") {
    throw new BookPublicationError(400, "book.editLockedWhileGenerating");
  }
}

/** 形の検査 → 審査。通ったバイト列（要らないチャンクを捨てたもの）を返す。 */
async function reviewUpload(input: Uint8Array): Promise<Uint8Array> {
  let bytes: Uint8Array;
  try {
    bytes = sanitizePngUpload(input).bytes;
  } catch (error) {
    if (error instanceof PngUploadError) {
      throw error.problem === "tooLarge"
        ? new BookPublicationError(413, "book.imageTooLarge")
        : new BookPublicationError(400, "book.imageInvalid");
    }
    throw error;
  }

  let allowed: boolean;
  try {
    allowed = (await moderateUploadedImage({ bytes, mimeType: "image/png" })).allowed === true;
  } catch {
    throw new BookPublicationError(503, "book.moderationUnavailable");
  }
  if (!allowed) {
    throw new BookPublicationError(403, "book.imageRejected");
  }
  return bytes;
}

/** 使わなくなった写真を消す。消せなくても処理自体は終わっているので、失敗は記録だけにする。 */
async function discardUpload(storageKey: string | null, keep: string | null): Promise<void> {
  if (!storageKey || storageKey === keep || !isUploadedAssetStorageKey(storageKey)) {
    return;
  }
  try {
    await bookAssetStorage.deleteUploadedImage(storageKey);
  } catch (error) {
    console.error("[bookImageReplacement] could not delete an unused upload", error);
  }
}

/**
 * 保存した写真を DB に結び付ける。結び付けられなかったら（審査を待つ間に本が消された、など）
 * 保存した写真を消してから失敗を返す: どこからも参照されない写真をストレージに残さない。
 */
async function attachOrDiscard(
  storageKey: string,
  previousKey: string | null,
  attach: () => Promise<unknown>
): Promise<void> {
  try {
    await attach();
  } catch (error) {
    // 写真の鍵はページ（表紙）ごとに 1 つ。すでに写真が入っていた所へ入れ直した場合、DB は
    // 同じ鍵を指したままなので消さない（消すと、DB が無い写真を指して絵が壊れる）。
    await discardUpload(storageKey, previousKey);
    throw error;
  }
}

async function loadPage(bookId: string, pageId: string) {
  const page = await prisma.page.findUnique({
    where: { id: pageId },
    select: {
      id: true,
      bookId: true,
      imageStorageKey: true,
      book: { select: { status: true } },
    },
  });
  if (!page || page.bookId !== bookId) {
    throw new BookPublicationError(404, "book.pageNotFound");
  }
  finishedOrThrow(page.book.status);
  return page;
}

async function loadBook(bookId: string) {
  const book = await prisma.book.findUnique({
    where: { id: bookId },
    select: {
      id: true,
      status: true,
      coverStorageKey: true,
      pages: {
        where: { pageIndex: 0 },
        take: 1,
        select: { imagePath: true, imageStorageKey: true },
      },
    },
  });
  if (!book) {
    throw new BookPublicationError(404, "book.notFound");
  }
  finishedOrThrow(book.status);
  return book;
}

export async function replacePageImage(
  bookId: string,
  pageId: string,
  input: Uint8Array
): Promise<ImageChange> {
  const page = await loadPage(bookId, pageId);
  const bytes = await reviewUpload(input);
  const { storageKey } = await bookAssetStorage.savePageImage({
    bookId,
    pageId,
    bytes,
    contentType: "image/png",
    source: "uploaded",
  });
  await attachOrDiscard(storageKey, page.imageStorageKey, () =>
    prisma.page.update({ where: { id: pageId }, data: { imageStorageKey: storageKey } })
  );
  return {
    imagePath: resolveImagePath({ imagePath: null, imageStorageKey: storageKey }),
    uploaded: true,
  };
}

/** AI の絵にもどす。AI の絵が無いページ（生成に失敗したページ）は、絵なしに戻る。 */
export async function restorePageImage(bookId: string, pageId: string): Promise<ImageChange> {
  const page = await loadPage(bookId, pageId);
  const generatedKey = buildPageImageStorageKey(bookId, pageId);
  const exists = (await bookAssetStorage.readPageImage(generatedKey)) !== null;
  const nextKey = exists ? generatedKey : null;
  await prisma.page.update({ where: { id: pageId }, data: { imageStorageKey: nextKey } });
  await discardUpload(page.imageStorageKey, nextKey);
  return {
    imagePath: resolveImagePath({ imagePath: null, imageStorageKey: nextKey }),
    uploaded: false,
  };
}

export async function replaceCoverImage(bookId: string, input: Uint8Array): Promise<ImageChange> {
  const book = await loadBook(bookId);
  const bytes = await reviewUpload(input);
  const { storageKey } = await bookAssetStorage.saveCoverImage({
    bookId,
    bytes,
    contentType: "image/png",
    source: "uploaded",
  });
  await attachOrDiscard(storageKey, book.coverStorageKey, () =>
    prisma.book.update({ where: { id: bookId }, data: { coverStorageKey: storageKey } })
  );
  return {
    imagePath: resolveCoverImagePath({ id: bookId, coverStorageKey: storageKey }, book.pages[0] ?? null),
    uploaded: true,
  };
}

/** AI の表紙にもどす。専用表紙が無い本は、これまでどおり 1 ページ目の絵が表紙になる。 */
export async function restoreCoverImage(bookId: string): Promise<ImageChange> {
  const book = await loadBook(bookId);
  const generatedKey = buildCoverImageStorageKey(bookId);
  const exists = (await bookAssetStorage.readPageImage(generatedKey)) !== null;
  const nextKey = exists ? generatedKey : null;
  await prisma.book.update({ where: { id: bookId }, data: { coverStorageKey: nextKey } });
  await discardUpload(book.coverStorageKey, nextKey);
  return {
    imagePath: resolveCoverImagePath({ id: bookId, coverStorageKey: nextKey }, book.pages[0] ?? null),
    uploaded: false,
  };
}
