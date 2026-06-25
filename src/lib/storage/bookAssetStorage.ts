export interface SavePageImageInput {
  bookId: string;
  pageId: string;
  bytes: Uint8Array;
  contentType: "image/png";
}

export interface SavePageImageResult {
  storageKey: string;
}

export interface PageImageData {
  bytes: Uint8Array;
  contentType: "image/png";
}

export interface BookAssetStorage {
  savePageImage(input: SavePageImageInput): Promise<SavePageImageResult>;
  readPageImage(storageKey: string): Promise<PageImageData | null>;
  deleteBookAssets(bookId: string): Promise<void>;
  /**
   * Optional: mint a short-lived signed URL for direct reads from the storage
   * provider. Only drivers backed by providers with native signed-URL support
   * implement this. Callers must run the access gate before minting.
   */
  createSignedReadUrl?(storageKey: string, ttlSeconds: number): Promise<string | null>;
}
