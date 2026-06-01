import type { BookAssetStorage } from "./bookAssetStorage";
import { createLocalBookAssetStorage } from "./localBookAssetStorage";
import { createRemoteBookAssetStorage } from "./remoteBookAssetStorage";

export type { BookAssetStorage, SavePageImageInput, SavePageImageResult } from "./bookAssetStorage";
export { createLocalBookAssetStorage } from "./localBookAssetStorage";
export { createRemoteBookAssetStorage } from "./remoteBookAssetStorage";

let localStorageInstance: BookAssetStorage | null = null;

function getBookStorageDriver(): string {
  return process.env.BOOK_STORAGE_DRIVER ?? "local";
}

function createBookAssetStorage(selectedDriver: string): BookAssetStorage {
  switch (selectedDriver) {
    case "local":
      if (process.env.NODE_ENV === "production" || process.env.VERCEL_ENV === "production") {
        throw new Error("Production BOOK_STORAGE_DRIVER must use remote storage, not local filesystem storage");
      }
      if (!localStorageInstance) {
        localStorageInstance = createLocalBookAssetStorage(process.cwd());
      }
      return localStorageInstance;
    case "remote":
      return createRemoteBookAssetStorage({
        baseUrl: process.env.BOOK_STORAGE_BASE_URL ?? "",
        writeToken: process.env.BOOK_STORAGE_WRITE_TOKEN ?? "",
      });
    default:
      throw new Error(`Unsupported BOOK_STORAGE_DRIVER: ${selectedDriver}`);
  }
}

export function getBookAssetStorage(): BookAssetStorage {
  return createBookAssetStorage(getBookStorageDriver());
}

export const bookAssetStorage: BookAssetStorage = {
  savePageImage(input) {
    return getBookAssetStorage().savePageImage(input);
  },
  resolvePageImageUrl(storageKey) {
    return getBookAssetStorage().resolvePageImageUrl(storageKey);
  },
  deleteBookAssets(bookId) {
    return getBookAssetStorage().deleteBookAssets(bookId);
  },
};
