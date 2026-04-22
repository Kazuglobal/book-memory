import type { BookAssetStorage } from "./bookAssetStorage";
import { LocalBookAssetStorage } from "./localBookAssetStorage";

export type { BookAssetStorage, SavePageImageBytesInput } from "./bookAssetStorage";
export { LocalBookAssetStorage } from "./localBookAssetStorage";

const bookStorageDriver = process.env.BOOK_STORAGE_DRIVER ?? "local";

function createBookAssetStorage(driver: string): BookAssetStorage {
  switch (driver) {
    case "local":
      return new LocalBookAssetStorage();
    default:
      throw new Error(`Unsupported BOOK_STORAGE_DRIVER: ${driver}`);
  }
}

const bookAssetStorage = createBookAssetStorage(bookStorageDriver);

export function getBookAssetStorage(): BookAssetStorage {
  return bookAssetStorage;
}
