export interface SavePageImageBytesInput {
  bookId: string;
  pageId: string;
  bytes: Uint8Array;
}

export interface BookAssetStorage {
  savePageImageBytes(input: SavePageImageBytesInput): Promise<string>;
  resolvePageImageUrl(storageKey: string): string;
  deleteBookAssets(bookId: string): Promise<void>;
}
