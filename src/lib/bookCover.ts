import "server-only";
import { bookAssetStorage } from "@/lib/storage";
import {
  buildPageImageStorageKey,
  parseCoverImageStorageKey,
  parsePageImageStorageKey,
} from "@/lib/storage/storageKey";

type CoverFallbackPage = {
  id: string;
  imageStorageKey: string | null;
  imageStatus: string;
};

export const COVER_FALLBACK_PAGE_QUERY = {
  where: { imageStatus: "completed", imageStorageKey: { not: null } },
  orderBy: { pageIndex: "asc" },
  select: { id: true, imageStorageKey: true, imageStatus: true },
} as const;

export function getDedicatedCoverKey(bookId: string, key: string | null): string | null {
  return key && parseCoverImageStorageKey(key)?.bookId === bookId ? key : null;
}

export function getCoverFallbackCandidates(
  bookId: string,
  pagesInOrder: readonly CoverFallbackPage[]
) {
  return pagesInOrder.flatMap(({ id, imageStorageKey, imageStatus }) => {
    if (imageStatus !== "completed" || !imageStorageKey) return [];
    const parsed = parsePageImageStorageKey(imageStorageKey);
    if (parsed?.bookId !== bookId || parsed.pageId !== id) return [];

    return [{
      key: parsed.source === "generated" ? imageStorageKey : buildPageImageStorageKey(bookId, id),
      hasGeneratedKey: parsed.source === "generated",
    }];
  });
}

export async function resolveCoverImagePath(
  book: { id: string; coverStorageKey: string | null },
  pagesInOrder: readonly CoverFallbackPage[]
): Promise<string | null> {
  const path = `/api/books/${book.id}/cover`;
  if (getDedicatedCoverKey(book.id, book.coverStorageKey)) return path;

  const candidates = getCoverFallbackCandidates(book.id, pagesInOrder);
  // A generated key is written after storage succeeds. An uploaded key can
  // also come from a legacy page whose original never reached this storage.
  if (candidates.some(({ hasGeneratedKey }) => hasGeneratedKey)) return path;
  for (const { key } of candidates) {
    // Only ask whether it is there: downloading every original on each list
    // render held whole images in memory just to pick a URL.
    if (await bookAssetStorage.hasPageImage(key)) return path;
  }
  return null;
}
