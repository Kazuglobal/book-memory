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

type CoverFallbackPage = { imageStorageKey: string | null; imageStatus: string };

/**
 * 表紙の代わりに使うページの取り方: AI の絵が付いた最初のページ（ページ番号の小さい順）。
 * 1ページ目の生成に失敗した本でも、2ページ目以降の AI の絵が表紙になる。
 * 全ページを読んでいる側は pickCoverFallbackPage で同じページを選ぶ。
 */
export const COVER_FALLBACK_PAGE_QUERY = {
  where: { imageStatus: "completed", imageStorageKey: { not: null } },
  orderBy: { pageIndex: "asc" },
  take: 1,
  select: { id: true, imageStorageKey: true, imageStatus: true },
} as const;

export function pickCoverFallbackPage<T extends CoverFallbackPage>(
  pagesInOrder: readonly T[]
): T | null {
  return (
    pagesInOrder.find((page) => page.imageStatus === "completed" && page.imageStorageKey) ?? null
  );
}

/**
 * 表紙に出す絵の出どころ。URL を作る側と表紙配信ルートが、同じこの判定を使う
 * （別々に判定すると、URL はあるのに 404 になる本ができる）。
 *
 * - "dedicated": 専用表紙（Book.coverStorageKey が、この本の表紙の鍵）
 * - "firstPage": AI の絵が付いた最初のページ（COVER_FALLBACK_PAGE_QUERY）の **AI の絵**。
 *   ページの「いまの絵」ではないので、そのページを写真に替えても表紙は替わらない（2026-12-06）
 * - null: 表紙の絵が無い
 *
 * imageStatus は生成の結果の記録で、写真の差し替えでは変わらない。
 * imageStorageKey の無い旧記録は、これまでどおり絵なし（SEC-007）。
 */
export function coverSource(
  bookId: string,
  coverStorageKey: string | null,
  firstPage: CoverFallbackPage | null | undefined
): "dedicated" | "firstPage" | null {
  if (coverStorageKey && parseCoverImageStorageKey(coverStorageKey)?.bookId === bookId) {
    return "dedicated";
  }
  return firstPage?.imageStatus === "completed" && firstPage.imageStorageKey ? "firstPage" : null;
}

/**
 * 一覧・共有面で使う「表紙画像の URL」を解決する。代用の絵も表紙配信ルート越し
 * （ページ配信ルートは「いまの絵」を返す）。
 *
 * coverStorageKey は省略可能にしない。省略可能だと、select に足し忘れた
 * クエリでも型が通ってしまい、専用表紙があるのに静かに1ページ目へ
 * フォールバックする（見た目は動くので気づけない）。imageStatus も同じ。
 */
export function resolveCoverImagePath(
  book: { id: string; coverStorageKey: string | null },
  firstPage: CoverFallbackPage | null | undefined
): string | null {
  return coverSource(book.id, book.coverStorageKey, firstPage)
    ? `/api/books/${book.id}/cover`
    : null;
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
