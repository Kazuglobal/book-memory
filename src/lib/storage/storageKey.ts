const SAFE_PATH_SEGMENT = /^[A-Za-z0-9_-]+$/;
// 持ち主がアップロードした写真は uploads/ の下に置く（2026-11-19）。AI の絵と同じ鍵に
// 上書きすると元の絵が消えて戻せないので、別の鍵にして DB の imageStorageKey /
// coverStorageKey だけを差し替える。「AI の絵にもどす」は鍵を元の形へ戻すだけ。
//
// 写真の鍵には、アップロードごとに違う印（.{uploadId}）が付く（2026-11-21）。ページごとに
// 1 つの鍵へ上書きしていたときは、並行する操作が同じ鍵を奪い合った: 「もどす」が、同時に
// 入れ直された新しい写真を消す。本を消した後に届いた入れ直しが、消せない写真を残す。
// 鍵が毎回違えば、「自分が書いた鍵」「自分が読んだ古い鍵」だけを安全に消せる。
// 区切りの "." は id に使える文字（英数字・_・-）に入っていないので、id と混ざらない。
const PAGE_IMAGE_STORAGE_KEY =
  /^books\/([A-Za-z0-9_-]+)\/(?:pages\/([A-Za-z0-9_-]+)|uploads\/pages\/([A-Za-z0-9_-]+)\.([A-Za-z0-9]{16,64}))\.png$/;
// 専用表紙は本文ページとは別階層に置く（books/{bookId}/cover.png）。
// pages/ 配下と分けることで、表紙だけの取得・削除・存在判定が単純になる。
const COVER_IMAGE_STORAGE_KEY =
  /^books\/([A-Za-z0-9_-]+)\/(?:cover|uploads\/cover\.([A-Za-z0-9]{16,64}))\.png$/;
const UPLOAD_ID = /^[A-Za-z0-9]{16,64}$/;

/** アップロード 1 回ごとの印。推測できない必要はなく、重ならなければよい。 */
function newUploadId(): string {
  return crypto.randomUUID().replace(/-/g, "");
}

/** その画像が AI の生成物か、持ち主がアップロードした写真か。 */
export type AssetSource = "generated" | "uploaded";
const INTERVIEW_PREVIEW_STORAGE_KEY =
  /^interviews\/([A-Za-z0-9_-]+)\/previews\/([A-Za-z0-9_-]+)\.png$/;

export function assertSafePathSegment(value: string, fieldName: string): void {
  if (!SAFE_PATH_SEGMENT.test(value)) {
    throw new Error(`Invalid ${fieldName}: ${value}`);
  }
}

/**
 * source が "uploaded" のときは、呼ぶたびに違う鍵を返す（uploadId を渡せばその鍵）。
 */
export function buildPageImageStorageKey(
  bookId: string,
  pageId: string,
  source: AssetSource = "generated",
  uploadId: string = newUploadId()
): string {
  assertSafePathSegment(bookId, "bookId");
  assertSafePathSegment(pageId, "pageId");
  if (source !== "uploaded") {
    return `books/${bookId}/pages/${pageId}.png`;
  }
  if (!UPLOAD_ID.test(uploadId)) {
    throw new Error(`Invalid uploadId: ${uploadId}`);
  }
  return `books/${bookId}/uploads/pages/${pageId}.${uploadId}.png`;
}

export function parsePageImageStorageKey(
  storageKey: string
): { bookId: string; pageId: string; source: AssetSource } | null {
  const match = PAGE_IMAGE_STORAGE_KEY.exec(storageKey);
  if (!match) {
    return null;
  }

  return match[2] !== undefined
    ? { bookId: match[1], pageId: match[2], source: "generated" }
    : { bookId: match[1], pageId: match[3], source: "uploaded" };
}

/**
 * source が "uploaded" のときは、呼ぶたびに違う鍵を返す（uploadId を渡せばその鍵）。
 */
export function buildCoverImageStorageKey(
  bookId: string,
  source: AssetSource = "generated",
  uploadId: string = newUploadId()
): string {
  assertSafePathSegment(bookId, "bookId");
  if (source !== "uploaded") {
    return `books/${bookId}/cover.png`;
  }
  if (!UPLOAD_ID.test(uploadId)) {
    throw new Error(`Invalid uploadId: ${uploadId}`);
  }
  return `books/${bookId}/uploads/cover.${uploadId}.png`;
}

export function parseCoverImageStorageKey(
  storageKey: string
): { bookId: string; source: AssetSource } | null {
  const match = COVER_IMAGE_STORAGE_KEY.exec(storageKey);
  if (!match) {
    return null;
  }

  return { bookId: match[1], source: match[2] ? "uploaded" : "generated" };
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
/** 持ち主がアップロードした写真（uploads/ の下）の鍵か。 */
export function isUploadedAssetStorageKey(storageKey: string): boolean {
  return (
    parsePageImageStorageKey(storageKey)?.source === "uploaded" ||
    parseCoverImageStorageKey(storageKey)?.source === "uploaded"
  );
}

export function isSupportedAssetStorageKey(storageKey: string): boolean {
  return (
    parsePageImageStorageKey(storageKey) !== null ||
    parseCoverImageStorageKey(storageKey) !== null ||
    parseInterviewPreviewStorageKey(storageKey) !== null
  );
}
