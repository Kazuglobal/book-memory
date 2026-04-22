export interface SavePageImageInput {
  bookId: string;
  pageId: string;
  bytes: Uint8Array;
  contentType: "image/png";
}

export interface SavePageImageResult {
  storageKey: string;
}

export interface BookAssetStorage {
  savePageImage(input: SavePageImageInput): Promise<SavePageImageResult>;
  resolvePageImageUrl(storageKey: string): string;
  deleteBookAssets(bookId: string): Promise<void>;
}
