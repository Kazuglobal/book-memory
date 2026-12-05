import { isValidUuid } from "./validation";

/**
 * The shelf page (`/shelf/{shareUuid}`) a visitor came from, read from `document.referrer`.
 *
 * The share API names the book's shelf only to the book's owner and the shelf's organizer:
 * the shelf page carries the join link, and a book's share URL travels further than the
 * shelf URL (AR-001). A visitor who opened the book from the shelf already holds that URL,
 * so the share page can lead them back to it without telling anyone anything new.
 *
 * Only a same-origin referrer counts: the browser sends just the origin across sites
 * (Referrer-Policy: strict-origin-when-cross-origin, next.config.mjs), and a shelf path
 * on another site is not ours to link to.
 */
export function shelfPathFromReferrer(referrer: string, origin: string): string | null {
  if (!referrer) {
    return null;
  }
  let url: URL;
  try {
    url = new URL(referrer);
  } catch {
    return null;
  }
  if (url.origin !== origin) {
    return null;
  }
  const match = /^\/shelf\/([^/]+)\/?$/.exec(url.pathname);
  if (!match || !isValidUuid(match[1])) {
    return null;
  }
  return `/shelf/${match[1]}`;
}
