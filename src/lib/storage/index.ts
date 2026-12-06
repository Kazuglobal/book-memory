import type { BookAssetStorage } from "./bookAssetStorage";
import { createLocalBookAssetStorage } from "./localBookAssetStorage";
import { createRemoteBookAssetStorage } from "./remoteBookAssetStorage";
import { createR2BookAssetStorage } from "./r2BookAssetStorage";
import { requireBookAssetsBucket } from "@/lib/cloudflare";

export type {
  BookAssetStorage,
  PageImageData,
  SaveCoverImageInput,
  SaveCoverImageResult,
  SavePageImageInput,
  SavePageImageResult,
  SaveInterviewPreviewImageInput,
  SaveInterviewPreviewImageResult,
} from "./bookAssetStorage";
export { createLocalBookAssetStorage } from "./localBookAssetStorage";
export { createRemoteBookAssetStorage } from "./remoteBookAssetStorage";
export { createR2BookAssetStorage } from "./r2BookAssetStorage";
export {
  buildCoverImageStorageKey,
  buildPageImageStorageKey,
  buildInterviewPreviewStorageKey,
  isSupportedAssetStorageKey,
  parseCoverImageStorageKey,
  parsePageImageStorageKey,
  parseInterviewPreviewStorageKey,
} from "./storageKey";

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
    case "r2":
      return createR2BookAssetStorage(requireBookAssetsBucket());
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
  saveCoverImage(input) {
    return getBookAssetStorage().saveCoverImage(input);
  },
  saveInterviewPreviewImage(input) {
    return getBookAssetStorage().saveInterviewPreviewImage(input);
  },
  readPageImage(storageKey) {
    return getBookAssetStorage().readPageImage(storageKey);
  },
  hasPageImage(storageKey) {
    return getBookAssetStorage().hasPageImage(storageKey);
  },
  deleteBookAssets(bookId) {
    return getBookAssetStorage().deleteBookAssets(bookId);
  },
  deleteInterviewPreviewImage(storageKey) {
    return getBookAssetStorage().deleteInterviewPreviewImage(storageKey);
  },
  deleteUploadedImage(storageKey) {
    return getBookAssetStorage().deleteUploadedImage(storageKey);
  },
  createSignedReadUrl(storageKey, ttlSeconds) {
    const storage = getBookAssetStorage();
    if (!storage.createSignedReadUrl) {
      return Promise.resolve(null);
    }
    return storage.createSignedReadUrl(storageKey, ttlSeconds);
  },
};

/**
 * Whether the active driver can mint signed read URLs. The image route uses
 * this to decide between redirecting (offloads bytes to the provider CDN) and
 * streaming through the app.
 */
export function supportsSignedReadUrls(): boolean {
  return typeof getBookAssetStorage().createSignedReadUrl === "function";
}
