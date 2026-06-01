import type {
  BookAssetStorage,
  SavePageImageInput,
  SavePageImageResult,
} from "./bookAssetStorage";

const SAFE_PATH_SEGMENT = /^[A-Za-z0-9_-]+$/;

type RemoteBookAssetStorageOptions = {
  baseUrl: string;
  writeToken: string;
};

function assertSafePathSegment(value: string, fieldName: string): void {
  if (!SAFE_PATH_SEGMENT.test(value)) {
    throw new Error(`Invalid ${fieldName}: ${value}`);
  }
}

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

function storageKeyFor(bookId: string, pageId: string): string {
  assertSafePathSegment(bookId, "bookId");
  assertSafePathSegment(pageId, "pageId");
  return `books/${bookId}/pages/${pageId}.png`;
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
      const storageKey = storageKeyFor(bookId, pageId);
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

    resolvePageImageUrl(storageKey: string): string {
      return `${normalizedBaseUrl}/${storageKey.replace(/^\/+/, "")}`;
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
