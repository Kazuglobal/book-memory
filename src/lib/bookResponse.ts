import {
  isUploadedAssetStorageKey,
  parseCoverImageStorageKey,
  parsePageImageStorageKey,
} from "@/lib/storage/storageKey";

type ImageLike = {
  imagePath: string | null;
  imageStorageKey?: string | null;
};

type PageLike = {
  id: string;
  pageIndex: number;
  text: string;
  imagePath: string | null;
  imageStorageKey?: string | null;
  imageStatus: string;
};

type BookLike = {
  id: string;
  title: string;
  illustrationStyle: string;
  status: string;
  createdAt: Date;
  pages: PageLike[];
  authorName?: string | null;
  isLatest?: boolean;
};

export function resolveImagePath(image: ImageLike): string | null {
  if (image.imageStorageKey) {
    const parsed = parsePageImageStorageKey(image.imageStorageKey);
    if (parsed) {
      // Storage-backed images are only reachable through the access-checked
      // image route; raw storage URLs are never exposed (SEC-007).
      return `/api/books/${parsed.bookId}/pages/${parsed.pageId}/image`;
    }
  }

  // Legacy static URLs bypass ownership/share revocation. Require migration
  // to a canonical storage key before displaying these images.
  return null;
}

/**
 * 一覧・共有面で使う「表紙画像の URL」を解決する。
 *
 * 1. 専用表紙（Book.coverStorageKey）があれば表紙配信ルートを返す
 * 2. なければ従来どおり本文1ページ目の画像へフォールバックする（既存の絵本用）
 * 3. どちらも無ければ null
 */
/**
 * coverStorageKey は省略可能にしない。省略可能だと、select に足し忘れた
 * クエリでも型が通ってしまい、専用表紙があるのに静かに1ページ目へ
 * フォールバックする（見た目は動くので気づけない）。
 */
export function resolveCoverImagePath(
  book: { id: string; coverStorageKey: string | null },
  firstPage: ImageLike | null | undefined
): string | null {
  if (book.coverStorageKey) {
    const parsed = parseCoverImageStorageKey(book.coverStorageKey);
    if (parsed) {
      // 表紙も本文画像と同じくアクセス検査付きのルート越しにのみ配信する。
      return `/api/books/${parsed.bookId}/cover`;
    }
  }

  return firstPage ? resolveImagePath(firstPage) : null;
}

export function toPageResponse(page: PageLike) {
  return {
    id: page.id,
    pageIndex: page.pageIndex,
    text: page.text,
    imagePath: resolveImagePath(page),
    imageStatus: page.imageStatus,
    // The reader shows the owner's photo whole instead of cropping it to the frame.
    imageUploaded: isUploadedAssetStorageKey(page.imageStorageKey ?? ""),
  };
}

export function toBookResponse<T extends BookLike>(book: T) {
  return {
    id: book.id,
    title: book.title,
    illustrationStyle: book.illustrationStyle,
    status: book.status,
    createdAt: book.createdAt,
    authorName: book.authorName ?? null,
    isLatest: book.isLatest ?? false,
    pages: book.pages.map(toPageResponse),
  };
}
