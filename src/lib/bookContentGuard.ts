export type BookTextContent = { title: string; pageTexts: string[]; profileJson?: string | null };

/** Compare the reviewed text inside the same database transaction as publication.
 * JSON is bound data, never SQL. A single JSON parameter avoids D1's binding limit.
 */
export function bookContentCondition(bookId: string, content: BookTextContent | null) {
  if (!content) return { sql: "0", bindings: [] as (string | number)[] };
  return {
    sql: 'EXISTS (SELECT 1 FROM "Book" WHERE "id" = ? AND "title" = ? AND "profileJson" IS ?) ' +
      'AND (SELECT COUNT(*) FROM "Page" WHERE "bookId" = ?) = ? ' +
      'AND NOT EXISTS (SELECT 1 FROM "Page" p WHERE p."bookId" = ? AND NOT EXISTS ' +
      '(SELECT 1 FROM json_each(?) e WHERE CAST(e.key AS INTEGER) = p."pageIndex" AND e.value = p."text"))',
    bindings: [bookId, content.title, content.profileJson ?? null, bookId, content.pageTexts.length, bookId, JSON.stringify(content.pageTexts)],
  };
}

export function matchesBookContent(
  book: { title: string; profileJson?: string | null; pages: { pageIndex: number; text: string }[] } | null,
  content: BookTextContent | null,
): boolean {
  return !!book && !!content && book.title === content.title &&
    (book.profileJson ?? null) === (content.profileJson ?? null) &&
    book.pages.length === content.pageTexts.length &&
    book.pages.every(page => content.pageTexts[page.pageIndex] === page.text);
}
