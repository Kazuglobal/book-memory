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

type RemoteBookAssetStorageOptions = {
  baseUrl: string;
  writeToken: string;
};

function assertSupportedContentType(contentType: "image/png"): void {
  if (contentType !== "image/png") {
    throw new Error(`Unsupported contentType: ${contentType}`);
  }
}

function normalizeBaseUrl(value: string): string {
  let url: URL;

  try {
    url = new URL(value);
  } catch {
    throw new Error("Invalid BOOK_STORAGE_BASE_URL: expected an absolute http(s) URL");
  }

  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new Error("Invalid BOOK_STORAGE_BASE_URL: expected an absolute http(s) URL");
  }

  if (process.env.NODE_ENV === "production" && url.protocol !== "https:") {
    throw new Error("BOOK_STORAGE_BASE_URL must use https in production");
  }

  url.search = "";
  url.hash = "";
  return url.toString().replace(/\/+$/, "");
}

export function createRemoteBookAssetStorage({
  baseUrl,
  writeToken,
}: RemoteBookAssetStorageOptions): BookAssetStorage {
  const normalizedBaseUrl = normalizeBaseUrl(baseUrl);

  if (!writeToken.trim()) {
    throw new Error("Missing required environment variable: BOOK_STORAGE_WRITE_TOKEN");
  }

  const storage: BookAssetStorage = {
    async savePageImage({
      bookId,
      pageId,
      bytes,
      contentType,
      source,
    }: SavePageImageInput): Promise<SavePageImageResult> {
      assertSupportedContentType(contentType);
      const storageKey = buildPageImageStorageKey(bookId, pageId, source);
      const response = await fetch(`${normalizedBaseUrl}/${storageKey}`, {
        method: "PUT",
        headers: {
          Authorization: `Bearer ${writeToken}`,
          "Content-Type": contentType,
        },
        body: Buffer.from(bytes),
      });

      if (!response.ok) {
        throw new Error(`Book storage upload failed with status ${response.status}`);
      }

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
      const response = await fetch(`${normalizedBaseUrl}/${storageKey}`, {
        method: "PUT",
        headers: {
          Authorization: `Bearer ${writeToken}`,
          "Content-Type": contentType,
        },
        body: Buffer.from(bytes),
      });

      if (!response.ok) {
        throw new Error(`Book storage upload failed with status ${response.status}`);
      }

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
      const response = await fetch(`${normalizedBaseUrl}/${storageKey}`, {
        method: "PUT",
        headers: {
          Authorization: `Bearer ${writeToken}`,
          "Content-Type": contentType,
        },
        body: Buffer.from(bytes),
      });
      if (!response.ok) {
        throw new Error(`Book storage upload failed with status ${response.status}`);
      }
      return { storageKey };
    },

    async readPageImage(storageKey: string): Promise<PageImageData | null> {
      if (!isSupportedAssetStorageKey(storageKey)) {
        return null;
      }

      const response = await fetch(`${normalizedBaseUrl}/${storageKey}`, {
        method: "GET",
        headers: {
          Authorization: `Bearer ${writeToken}`,
        },
      });

      if (response.status === 404) {
        return null;
      }

      if (!response.ok) {
        throw new Error(`Book storage read failed with status ${response.status}`);
      }

      const bytes = new Uint8Array(await response.arrayBuffer());
      return { bytes, contentType: "image/png" };
    },

    async hasPageImage(storageKey: string): Promise<boolean> {
      if (!isSupportedAssetStorageKey(storageKey)) {
        return false;
      }

      const response = await fetch(`${normalizedBaseUrl}/${storageKey}`, {
        method: "HEAD",
        headers: {
          Authorization: `Bearer ${writeToken}`,
        },
      });

      if (response.status === 404) {
        return false;
      }
      // 汎用の置き場は HEAD を受けないことがある。そのときだけ GET で確かめる。
      if (response.status === 405 || response.status === 501) {
        return (await storage.readPageImage(storageKey)) !== null;
      }
      if (!response.ok) {
        throw new Error(`Book storage check failed with status ${response.status}`);
      }
      return true;
    },

    async deleteBookAssets(bookId: string): Promise<void> {
      assertSafePathSegment(bookId, "bookId");
      // books/{bookId} プレフィックスごと削除するため、pages/ と cover.png の両方が消える。
      const response = await fetch(`${normalizedBaseUrl}/books/${bookId}`, {
        method: "DELETE",
        headers: {
          Authorization: `Bearer ${writeToken}`,
        },
      });

      if (!response.ok && response.status !== 404) {
        throw new Error(`Book storage delete failed with status ${response.status}`);
      }
    },

    async deleteInterviewPreviewImage(storageKey: string): Promise<void> {
      if (!storageKey.startsWith("interviews/") || !isSupportedAssetStorageKey(storageKey)) {
        throw new Error("Invalid interview preview storage key");
      }
      const response = await fetch(`${normalizedBaseUrl}/${storageKey}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${writeToken}` },
      });
      if (!response.ok && response.status !== 404) {
        throw new Error(`Book storage delete failed with status ${response.status}`);
      }
    },

    async deleteUploadedImage(storageKey: string): Promise<void> {
      if (!isUploadedAssetStorageKey(storageKey)) {
        throw new Error("Invalid uploaded image storage key");
      }
      const response = await fetch(`${normalizedBaseUrl}/${storageKey}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${writeToken}` },
      });
      if (!response.ok && response.status !== 404) {
        throw new Error(`Book storage delete failed with status ${response.status}`);
      }
    },
  };
  return storage;
}
