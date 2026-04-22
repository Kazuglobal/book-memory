import fs from "node:fs/promises";
import path from "node:path";

import type { BookAssetStorage, SavePageImageInput, SavePageImageResult } from "./bookAssetStorage";

const SAFE_PATH_SEGMENT = /^[A-Za-z0-9_-]+$/;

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

export function createLocalBookAssetStorage(appRoot: string): BookAssetStorage {
  return {
    async savePageImage({
      bookId,
      pageId,
      bytes,
      contentType,
    }: SavePageImageInput): Promise<SavePageImageResult> {
      assertSafePathSegment(bookId, "bookId");
      assertSafePathSegment(pageId, "pageId");
      assertSupportedContentType(contentType);

      const storageKey = `books/${bookId}/pages/${pageId}.png`;
      const absolutePath = path.join(appRoot, "public", storageKey);

      await fs.mkdir(path.dirname(absolutePath), { recursive: true });
      await fs.writeFile(absolutePath, bytes);

      return { storageKey };
    },

    resolvePageImageUrl(storageKey: string): string {
      return `/${storageKey}`;
    },

    async deleteBookAssets(bookId: string): Promise<void> {
      assertSafePathSegment(bookId, "bookId");

      const absoluteDir = path.join(appRoot, "public", "books", bookId);
      await fs.rm(absoluteDir, { recursive: true, force: true });
    },
  };
}
