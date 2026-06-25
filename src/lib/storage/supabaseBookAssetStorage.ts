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

type SupabaseBookAssetStorageOptions = {
  baseUrl: string;
  serviceRoleKey: string;
  bucket: string;
};

const SAFE_BUCKET = /^[A-Za-z0-9_-]+$/;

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

export function createSupabaseBookAssetStorage({
  baseUrl,
  serviceRoleKey,
  bucket,
}: SupabaseBookAssetStorageOptions): BookAssetStorage {
  const normalizedBaseUrl = normalizeBaseUrl(baseUrl);

  if (!serviceRoleKey.trim()) {
    throw new Error("Missing required environment variable: BOOK_STORAGE_WRITE_TOKEN");
  }

  if (!SAFE_BUCKET.test(bucket)) {
    throw new Error(`Invalid BOOK_STORAGE_BUCKET: ${bucket}`);
  }

  const storageApiBase = `${normalizedBaseUrl}/storage/v1`;
  const authHeaders = {
    Authorization: `Bearer ${serviceRoleKey}`,
    apikey: serviceRoleKey,
  };

  return {
    async savePageImage({
      bookId,
      pageId,
      bytes,
      contentType,
    }: SavePageImageInput): Promise<SavePageImageResult> {
      assertSupportedContentType(contentType);
      const storageKey = buildPageImageStorageKey(bookId, pageId);
      const response = await fetch(`${storageApiBase}/object/${bucket}/${storageKey}`, {
        method: "PUT",
        headers: {
          ...authHeaders,
          "Content-Type": contentType,
          "x-upsert": "true",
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

      const response = await fetch(`${storageApiBase}/object/${bucket}/${storageKey}`, {
        method: "GET",
        headers: authHeaders,
      });

      if (response.status === 404 || response.status === 400) {
        return null;
      }

      if (!response.ok) {
        throw new Error(`Book storage read failed with status ${response.status}`);
      }

      const bytes = new Uint8Array(await response.arrayBuffer());
      return { bytes, contentType: "image/png" };
    },

    async createSignedReadUrl(storageKey: string, ttlSeconds: number): Promise<string | null> {
      if (!parsePageImageStorageKey(storageKey)) {
        return null;
      }

      const response = await fetch(`${storageApiBase}/object/sign/${bucket}/${storageKey}`, {
        method: "POST",
        headers: {
          ...authHeaders,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ expiresIn: ttlSeconds }),
      });

      if (response.status === 404 || response.status === 400) {
        return null;
      }

      if (!response.ok) {
        throw new Error(`Book storage sign failed with status ${response.status}`);
      }

      const payload = (await response.json()) as { signedURL?: string };
      if (!payload.signedURL) {
        throw new Error("Book storage sign response is missing signedURL");
      }

      const signedPath = payload.signedURL.startsWith("/")
        ? payload.signedURL
        : `/${payload.signedURL}`;
      return `${storageApiBase}${signedPath}`;
    },

    async deleteBookAssets(bookId: string): Promise<void> {
      assertSafePathSegment(bookId, "bookId");

      const prefix = `books/${bookId}/pages`;
      const listResponse = await fetch(`${storageApiBase}/object/list/${bucket}`, {
        method: "POST",
        headers: {
          ...authHeaders,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ prefix, limit: 1000 }),
      });

      if (listResponse.status === 404) {
        return;
      }

      if (!listResponse.ok) {
        throw new Error(`Book storage list failed with status ${listResponse.status}`);
      }

      const objects = (await listResponse.json()) as Array<{ name?: string }>;
      const keys = objects
        .map((object) => object.name)
        .filter((name): name is string => Boolean(name))
        .map((name) => `${prefix}/${name}`);

      if (keys.length === 0) {
        return;
      }

      const deleteResponse = await fetch(`${storageApiBase}/object/${bucket}`, {
        method: "DELETE",
        headers: {
          ...authHeaders,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ prefixes: keys }),
      });

      if (!deleteResponse.ok && deleteResponse.status !== 404) {
        throw new Error(`Book storage delete failed with status ${deleteResponse.status}`);
      }
    },
  };
}
