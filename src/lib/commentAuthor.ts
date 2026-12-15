// Comments posted without a name are stored with this placeholder (the column is
// NOT NULL, and existing rows already hold it). It is a storage value, not display
// copy: show it through localizedCommentAuthor() so English readers see
// "Anonymous" instead of the Japanese word.
export const ANONYMOUS_COMMENT_AUTHOR = "匿名";

export function localizedCommentAuthor(storedName: string, anonymousLabel: string): string {
  return storedName === ANONYMOUS_COMMENT_AUTHOR ? anonymousLabel : storedName;
}
