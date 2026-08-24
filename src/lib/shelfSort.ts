/**
 * 棚に並ぶ絵本の並び順。3D本棚とフォールバックの一覧で同じ順序に
 * なるよう、1か所にまとめている。
 */

export type ShelfSortKey = "newest" | "name";

export interface SortableShelfBook {
  authorName: string | null;
  createdAt: string;
}

export function sortShelfBooks<T extends SortableShelfBook>(
  books: readonly T[],
  sortKey: ShelfSortKey
): T[] {
  const sorted = [...books];
  if (sortKey === "name") {
    sorted.sort((a, b) => (a.authorName ?? "").localeCompare(b.authorName ?? "", "ja"));
  } else {
    sorted.sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }
  return sorted;
}
