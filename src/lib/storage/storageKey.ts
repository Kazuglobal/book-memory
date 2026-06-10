const SAFE_PATH_SEGMENT = /^[A-Za-z0-9_-]+$/;
const PAGE_IMAGE_STORAGE_KEY = /^books\/([A-Za-z0-9_-]+)\/pages\/([A-Za-z0-9_-]+)\.png$/;

export function assertSafePathSegment(value: string, fieldName: string): void {
  if (!SAFE_PATH_SEGMENT.test(value)) {
    throw new Error(`Invalid ${fieldName}: ${value}`);
  }
}

export function buildPageImageStorageKey(bookId: string, pageId: string): string {
  assertSafePathSegment(bookId, "bookId");
  assertSafePathSegment(pageId, "pageId");
  return `books/${bookId}/pages/${pageId}.png`;
}

export function parsePageImageStorageKey(
  storageKey: string
): { bookId: string; pageId: string } | null {
  const match = PAGE_IMAGE_STORAGE_KEY.exec(storageKey);
  if (!match) {
    return null;
  }

  return { bookId: match[1], pageId: match[2] };
}
