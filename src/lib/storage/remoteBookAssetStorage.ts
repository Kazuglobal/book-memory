import type {
  BookAssetStorage,
  PageImageData,
  SavePageImageInput,
  SavePageImageResult,
} from "./bookAssetStorage";
import {
  assertSafePathSegment,
  buildPageImageStorageKey,
  parsePageImageStorageKey,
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

  return {
    async savePageImage({
      bookId,
      pageId,
      bytes,
      contentType,
    }: SavePageImageInput): Promise<SavePageImageResult> {
      assertSupportedContentType(contentType);
      const storageKey = buildPageImageStorageKey(bookId, pageId);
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
      if (!parsePageImageStorageKey(storageKey)) {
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

    async deleteBookAssets(bookId: string): Promise<void> {
      assertSafePathSegment(bookId, "bookId");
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
  };
}
