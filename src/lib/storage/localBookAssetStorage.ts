import fs from "node:fs/promises";
import path from "node:path";

import type {
  BookAssetStorage,
  PageImageData,
  SaveCoverImageInput,
  SaveCoverImageResult,
  SavePageImageInput,
  SavePageImageResult,
  SaveInterviewPreviewImageInput,
  SaveInterviewPreviewImageResult,
} from "./bookAssetStorage";
import {
  assertSafePathSegment,
  buildCoverImageStorageKey,
  buildPageImageStorageKey,
  buildInterviewPreviewStorageKey,
  isSupportedAssetStorageKey,
  isUploadedAssetStorageKey,
} from "./storageKey";

function assertSupportedContentType(contentType: "image/png"): void {
  if (contentType !== "image/png") {
    throw new Error(`Unsupported contentType: ${contentType}`);
  }
}

async function isFile(absolutePath: string): Promise<boolean> {
  try {
    return (await fs.stat(absolutePath)).isFile();
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return false;
    }
    throw error;
  }
}

async function readFileIfExists(absolutePath: string): Promise<Uint8Array | null> {
  try {
    return await fs.readFile(absolutePath);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return null;
    }
    throw error;
  }
}

export function createLocalBookAssetStorage(appRoot: string): BookAssetStorage {
  // Images intentionally live outside public/ so Next.js never serves them
  // statically; all reads must pass the access-checked image API route.
  const privateRoot = path.join(appRoot, "storage");
  // Legacy files are quarantined outside public/ before builds/development.
  const legacyPublicRoot = path.join(appRoot, "storage", "legacy-public");

  return {
    async savePageImage({
      bookId,
      pageId,
      bytes,
      contentType,
      source,
    }: SavePageImageInput): Promise<SavePageImageResult> {
      assertSupportedContentType(contentType);

      const storageKey = buildPageImageStorageKey(bookId, pageId, source);
      const absolutePath = path.join(privateRoot, storageKey);

      await fs.mkdir(path.dirname(absolutePath), { recursive: true });
      await fs.writeFile(absolutePath, bytes);

      return { storageKey };
    },

    async saveCoverImage({
      bookId,
      bytes,
      contentType,
      source,
    }: SaveCoverImageInput): Promise<SaveCoverImageResult> {
      assertSupportedContentType(contentType);

      const storageKey = buildCoverImageStorageKey(bookId, source);
      const absolutePath = path.join(privateRoot, storageKey);

      await fs.mkdir(path.dirname(absolutePath), { recursive: true });
      await fs.writeFile(absolutePath, bytes);

      return { storageKey };
    },

    async saveInterviewPreviewImage({
      interviewId,
      previewId,
      bytes,
      contentType,
    }: SaveInterviewPreviewImageInput): Promise<SaveInterviewPreviewImageResult> {
      assertSupportedContentType(contentType);
      const storageKey = buildInterviewPreviewStorageKey(interviewId, previewId);
      const absolutePath = path.join(privateRoot, storageKey);
      await fs.mkdir(path.dirname(absolutePath), { recursive: true });
      await fs.writeFile(absolutePath, bytes);
      return { storageKey };
    },

    async readPageImage(storageKey: string): Promise<PageImageData | null> {
      if (!isSupportedAssetStorageKey(storageKey)) {
        return null;
      }

      const bytes =
        (await readFileIfExists(path.join(privateRoot, storageKey))) ??
        (await readFileIfExists(path.join(legacyPublicRoot, storageKey)));

      if (!bytes) {
        return null;
      }

      return { bytes, contentType: "image/png" };
    },

    async hasPageImage(storageKey: string): Promise<boolean> {
      if (!isSupportedAssetStorageKey(storageKey)) {
        return false;
      }
      return (
        (await isFile(path.join(privateRoot, storageKey))) ||
        (await isFile(path.join(legacyPublicRoot, storageKey)))
      );
    },

    async deleteBookAssets(bookId: string): Promise<void> {
      assertSafePathSegment(bookId, "bookId");

      // books/{bookId} 配下をまるごと消すので、pages/ も cover.png も同時に消える。
      await fs.rm(path.join(privateRoot, "books", bookId), { recursive: true, force: true });
      await fs.rm(path.join(legacyPublicRoot, "books", bookId), { recursive: true, force: true });
    },

    async deleteInterviewPreviewImage(storageKey: string): Promise<void> {
      if (!storageKey.startsWith("interviews/") || !isSupportedAssetStorageKey(storageKey)) {
        throw new Error("Invalid interview preview storage key");
      }
      await fs.rm(path.join(privateRoot, storageKey), { force: true });
      await fs.rm(path.join(legacyPublicRoot, storageKey), { force: true });
    },

    async deleteUploadedImage(storageKey: string): Promise<void> {
      if (!isUploadedAssetStorageKey(storageKey)) {
        throw new Error("Invalid uploaded image storage key");
      }
      await fs.rm(path.join(privateRoot, storageKey), { force: true });
    },
  };
}
