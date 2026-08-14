const SAFE_PATH_SEGMENT = /^[A-Za-z0-9_-]+$/;
const PAGE_IMAGE_STORAGE_KEY = /^books\/([A-Za-z0-9_-]+)\/pages\/([A-Za-z0-9_-]+)\.png$/;
// 専用表紙は本文ページとは別階層に置く（books/{bookId}/cover.png）。
// pages/ 配下と分けることで、表紙だけの取得・削除・存在判定が単純になる。
const COVER_IMAGE_STORAGE_KEY = /^books\/([A-Za-z0-9_-]+)\/cover\.png$/;
const INTERVIEW_PREVIEW_STORAGE_KEY =
  /^interviews\/([A-Za-z0-9_-]+)\/previews\/([A-Za-z0-9_-]+)\.png$/;

export function assertSafePathSegment(value: string, fieldName: string): void {
  if (!SAFE_PATH_SEGMENT.test(value)) {
    throw new Error(`Invalid ${fieldName}: ${value}`);
  }
}

export function buildPageImageStorageKey(bookId: string, pageId: string): string {
  assertSafePathSegment(bookId, "bookId");
  assertSafePathSegment(pageId, "pageId");
  return `books/${bookId}/pages/${pageId}.png`;
}

export function parsePageImageStorageKey(
  storageKey: string
): { bookId: string; pageId: string } | null {
  const match = PAGE_IMAGE_STORAGE_KEY.exec(storageKey);
  if (!match) {
    return null;
  }

  return { bookId: match[1], pageId: match[2] };
}

export function buildCoverImageStorageKey(bookId: string): string {
  assertSafePathSegment(bookId, "bookId");
  return `books/${bookId}/cover.png`;
}

export function parseCoverImageStorageKey(
  storageKey: string
): { bookId: string } | null {
  const match = COVER_IMAGE_STORAGE_KEY.exec(storageKey);
  if (!match) {
    return null;
  }

  return { bookId: match[1] };
}

export function buildInterviewPreviewStorageKey(
  interviewId: string,
  previewId: string
): string {
  assertSafePathSegment(interviewId, "interviewId");
  assertSafePathSegment(previewId, "previewId");
  return `interviews/${interviewId}/previews/${previewId}.png`;
}

export function parseInterviewPreviewStorageKey(
  storageKey: string
): { interviewId: string; previewId: string } | null {
  const match = INTERVIEW_PREVIEW_STORAGE_KEY.exec(storageKey);
  return match ? { interviewId: match[1], previewId: match[2] } : null;
}

/**
 * ドライバの読み取り系が受け付けてよいキー形状かどうか。
 * 本文ページ画像、専用表紙、所有者限定プレビューだけを許可し、
 * それ以外（パストラバーサルを含む任意文字列）は弾く。
 */
export function isSupportedAssetStorageKey(storageKey: string): boolean {
  return (
    parsePageImageStorageKey(storageKey) !== null ||
    parseCoverImageStorageKey(storageKey) !== null ||
    parseInterviewPreviewStorageKey(storageKey) !== null
  );
}
