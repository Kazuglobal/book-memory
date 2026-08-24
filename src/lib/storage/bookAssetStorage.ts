export interface SavePageImageInput {
  bookId: string;
  pageId: string;
  bytes: Uint8Array;
  contentType: "image/png";
}

export interface SavePageImageResult {
  storageKey: string;
}

/** 専用表紙画像の保存入力。ページと違い bookId 1つでキーが決まる。 */
export interface SaveCoverImageInput {
  bookId: string;
  bytes: Uint8Array;
  contentType: "image/png";
}

export interface SaveCoverImageResult {
  storageKey: string;
}

export interface SaveInterviewPreviewImageInput {
  interviewId: string;
  previewId: string;
  bytes: Uint8Array;
  contentType: "image/png";
}

export interface SaveInterviewPreviewImageResult {
  storageKey: string;
}

export interface PageImageData {
  bytes: Uint8Array;
  contentType: "image/png";
}

export interface BookAssetStorage {
  savePageImage(input: SavePageImageInput): Promise<SavePageImageResult>;
  /**
   * 専用表紙（books/{bookId}/cover.png）を保存する。
   * 本文ページ画像と同じバイト列形式（PNG）で、書き込み経路も savePageImage と揃える。
   */
  saveCoverImage(input: SaveCoverImageInput): Promise<SaveCoverImageResult>;
  /** Store a private, owner-only preview outside D1's one-megabyte row limit. */
  saveInterviewPreviewImage(
    input: SaveInterviewPreviewImageInput
  ): Promise<SaveInterviewPreviewImageResult>;
  /**
   * キー指定でアセットのバイト列を読む。ページ画像・表紙画像のどちらのキーでも
   * 受け付けるドライバ非依存の読み取り口（`isSupportedAssetStorageKey` で形状を検証）。
   */
  readPageImage(storageKey: string): Promise<PageImageData | null>;
  /** 本文ページ画像と専用表紙を含む、その Book のアセットをすべて削除する。 */
  deleteBookAssets(bookId: string): Promise<void>;
  deleteInterviewPreviewImage(storageKey: string): Promise<void>;
  /**
   * Optional: mint a short-lived signed URL for direct reads from the storage
   * provider. Only drivers backed by providers with native signed-URL support
   * implement this. Callers must run the access gate before minting.
   */
  createSignedReadUrl?(storageKey: string, ttlSeconds: number): Promise<string | null>;
}
