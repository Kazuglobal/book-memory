import type {
  BookAssetStorage,
  PageImageData,
  SaveCoverImageInput,
  SaveCoverImageResult,
  SaveInterviewPreviewImageInput,
  SaveInterviewPreviewImageResult,
  SavePageImageInput,
  SavePageImageResult,
} from "./bookAssetStorage";
import {
  assertSafePathSegment,
  buildCoverImageStorageKey,
  buildInterviewPreviewStorageKey,
  buildPageImageStorageKey,
  isSupportedAssetStorageKey,
  isUploadedAssetStorageKey,
} from "./storageKey";

function assertPng(contentType: "image/png"): void {
  if (contentType !== "image/png") {
    throw new Error(`Unsupported contentType: ${contentType}`);
  }
}

async function putPng(bucket: R2Bucket, key: string, bytes: Uint8Array): Promise<void> {
  await bucket.put(key, bytes, {
    httpMetadata: {
      contentType: "image/png",
      cacheControl: "private, no-store",
    },
    customMetadata: { access: "application-gated" },
  });
}

async function deletePrefix(bucket: R2Bucket, prefix: string): Promise<void> {
  let cursor: string | undefined;
  do {
    const listed = await bucket.list({ prefix, limit: 1000, cursor });
    if (listed.objects.length > 0) {
      await bucket.delete(listed.objects.map((object) => object.key));
    }
    cursor = listed.truncated ? listed.cursor : undefined;
  } while (cursor);
}

export function createR2BookAssetStorage(bucket: R2Bucket): BookAssetStorage {
  return {
    async savePageImage({
      bookId,
      pageId,
      bytes,
      contentType,
      source,
    }: SavePageImageInput): Promise<SavePageImageResult> {
      assertPng(contentType);
      const storageKey = buildPageImageStorageKey(bookId, pageId, source);
      await putPng(bucket, storageKey, bytes);
      return { storageKey };
    },

    async saveCoverImage({
      bookId,
      bytes,
      contentType,
      source,
    }: SaveCoverImageInput): Promise<SaveCoverImageResult> {
      assertPng(contentType);
      const storageKey = buildCoverImageStorageKey(bookId, source);
      await putPng(bucket, storageKey, bytes);
      return { storageKey };
    },

    async saveInterviewPreviewImage({
      interviewId,
      previewId,
      bytes,
      contentType,
    }: SaveInterviewPreviewImageInput): Promise<SaveInterviewPreviewImageResult> {
      assertPng(contentType);
      const storageKey = buildInterviewPreviewStorageKey(interviewId, previewId);
      await putPng(bucket, storageKey, bytes);
      return { storageKey };
    },

    async readPageImage(storageKey: string): Promise<PageImageData | null> {
      if (!isSupportedAssetStorageKey(storageKey)) {
        return null;
      }
      const object = await bucket.get(storageKey);
      if (!object) {
        return null;
      }
      return {
        bytes: new Uint8Array(await object.arrayBuffer()),
        contentType: "image/png",
      };
    },

    async hasPageImage(storageKey: string): Promise<boolean> {
      if (!isSupportedAssetStorageKey(storageKey)) {
        return false;
      }
      // head は本体を転送しない。
      return (await bucket.head(storageKey)) !== null;
    },

    async deleteBookAssets(bookId: string): Promise<void> {
      assertSafePathSegment(bookId, "bookId");
      await deletePrefix(bucket, `books/${bookId}/`);
    },

    async deleteInterviewPreviewImage(storageKey: string): Promise<void> {
      if (!storageKey.startsWith("interviews/") || !isSupportedAssetStorageKey(storageKey)) {
        throw new Error("Invalid interview preview storage key");
      }
      await bucket.delete(storageKey);
    },

    async deleteUploadedImage(storageKey: string): Promise<void> {
      if (!isUploadedAssetStorageKey(storageKey)) {
        throw new Error("Invalid uploaded image storage key");
      }
      await bucket.delete(storageKey);
    },
  };
}
