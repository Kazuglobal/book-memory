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
import {
  completePendingAssetDeletion,
  enqueuePendingAssetDeletion,
  recordPendingAssetDeletionError,
} from "./pendingAssetDeletion";
import {
  swapCoverImageWithDeletionOutbox,
  swapPageImageWithDeletionOutbox,
} from "./pendingAssetDeletionAtomic";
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
//
// 並行する操作（2026-11-21）: 審査は数秒〜数十秒かかり、その間に別のタブが同じ絵を入れ直す・
// もどす・本ごと消す、がありうる。そこで
//   1. 写真の鍵はアップロードごとに違う（storageKey.ts）。同じ鍵を 2 つの操作が書くことはない。
//   2. DB は「処理の最初に読んだ鍵のままなら書き換える」（updateMany の where に前の鍵を入れる）。
//      書き換えられなかった側（先を越された・本が消えた）は、自分が保存した写真を消して 409。
//   3. 書き換えられた側だけが、自分が読んだ古い写真を消す。その鍵を DB が指すことは二度とない。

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

/**
 * トランザクション内で PendingAssetDeletion へ削除予約済みの写真を即時削除する。
 * 成功すれば予約行を片付け、失敗しても予約行は D1 に確定済みのため定期処理で必ず回収される。
 */
async function deleteReservedUpload(storageKey: string | null): Promise<void> {
  if (!storageKey || !isUploadedAssetStorageKey(storageKey)) {
    return;
  }
  try {
    await bookAssetStorage.deleteUploadedImage(storageKey);
    await completePendingAssetDeletion("uploaded_image", storageKey);
  } catch (error) {
    console.error("[bookImageReplacement] could not delete an unused upload", error);
    await recordPendingAssetDeletionError("uploaded_image", storageKey, error);
  }
}

/**
 * DB トランザクション自体が例外で失敗したときに、直前に保存した未予約の写真を片付ける。
 * 即時削除に失敗した場合は永続キューへフォールバック登録する。
 */
async function discardUnreservedUpload(storageKey: string | null): Promise<void> {
  if (!storageKey || !isUploadedAssetStorageKey(storageKey)) {
    return;
  }
  try {
    await bookAssetStorage.deleteUploadedImage(storageKey);
  } catch (error) {
    console.error("[bookImageReplacement] could not delete an unused upload", error);
    await enqueuePendingAssetDeletion("uploaded_image", storageKey, error);
  }
}

/**
 * 「前の鍵のままなら書き換え、外れた古い写真（または競合で不要になった新しい写真）の
 * 削除予約を同じ D1 トランザクション内で記録する」を実行する。
 * 書き換えられなかった側（先を越された・本が消えた）は、予約済みの written を即時削除して 409。
 * DB トランザクション自体が例外で失敗したときは未予約の written を片付ける。
 */
async function swapOrDiscard(
  written: string | null,
  swap: () => Promise<{ updated: boolean }>
): Promise<void> {
  let updated: boolean;
  try {
    updated = (await swap()).updated;
  } catch (error) {
    await discardUnreservedUpload(written);
    throw error;
  }
  if (!updated) {
    await deleteReservedUpload(written);
    throw new BookPublicationError(409, "book.contentChanged");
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
  await swapOrDiscard(storageKey, () =>
    swapPageImageWithDeletionOutbox({
      pageId,
      bookId,
      expectedKey: page.imageStorageKey,
      nextKey: storageKey,
    })
  );
  await deleteReservedUpload(page.imageStorageKey);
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
  if (page.imageStorageKey !== nextKey) {
    await swapOrDiscard(null, () =>
      swapPageImageWithDeletionOutbox({
        pageId,
        bookId,
        expectedKey: page.imageStorageKey,
        nextKey,
      })
    );
    await deleteReservedUpload(page.imageStorageKey);
  }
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
  await swapOrDiscard(storageKey, () =>
    swapCoverImageWithDeletionOutbox({
      bookId,
      expectedKey: book.coverStorageKey,
      nextKey: storageKey,
    })
  );
  await deleteReservedUpload(book.coverStorageKey);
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
  if (book.coverStorageKey !== nextKey) {
    await swapOrDiscard(null, () =>
      swapCoverImageWithDeletionOutbox({
        bookId,
        expectedKey: book.coverStorageKey,
        nextKey,
      })
    );
    await deleteReservedUpload(book.coverStorageKey);
  }
  return {
    imagePath: resolveCoverImagePath({ id: bookId, coverStorageKey: nextKey }, book.pages[0] ?? null),
    uploaded: false,
  };
}
