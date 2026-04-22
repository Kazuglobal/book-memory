import type { BookAssetStorage } from "./bookAssetStorage";
import { createLocalBookAssetStorage } from "./localBookAssetStorage";

export type { BookAssetStorage, SavePageImageInput, SavePageImageResult } from "./bookAssetStorage";
export { createLocalBookAssetStorage } from "./localBookAssetStorage";

let localStorageInstance: BookAssetStorage | null = null;

function getBookStorageDriver(): string {
  return process.env.BOOK_STORAGE_DRIVER ?? "local";
}

function createBookAssetStorage(selectedDriver: string): BookAssetStorage {
  switch (selectedDriver) {
    case "local":
      if (!localStorageInstance) {
        localStorageInstance = createLocalBookAssetStorage(process.cwd());
      }
      return localStorageInstance;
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
