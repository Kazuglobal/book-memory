import type { BookSummary } from "@/types";

/** 曲面の本棚に並べる絵本。棚ページが渡す形（Shelf3DCard と同じ）。 */
export type ArchiveBook = BookSummary & {
  publicShareUuid?: string | null;
  /** 見本の本棚（LP）でキャプションに出す副題。実本棚では未設定。 */
  subtitle?: string | null;
};

/** 巻数の表記。1 → "01"。100 冊を超えても桁を落とさない。 */
export function volumeNumber(index: number): string {
  return String(index + 1).padStart(2, "0");
}

/** CSS の url() に入れる値。引用符とバックスラッシュだけ逃がす。 */
export function cssUrl(path: string): string {
  return `url("${path.replace(/["\\]/g, "\\$&")}")`;
}

/** 古い順（No.01 が最初に並んだ本）。同時刻は id で決める。 */
export function orderShelfBooks<T extends { id: string; createdAt: string }>(books: readonly T[]): T[] {
  return [...books].sort((a, b) => {
    const diff = new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
    return diff !== 0 ? diff : a.id.localeCompare(b.id);
  });
}
