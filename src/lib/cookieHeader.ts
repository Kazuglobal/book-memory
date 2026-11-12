/**
 * Decodes one cookie value from a raw Cookie header.
 *
 * `decodeURIComponent` throws on a malformed escape ("100%", "%E0%A4%A"). Any
 * cookie on the site can carry one, and the throw turned the whole request
 * into a 500. An undecodable value is returned as written: it then simply
 * fails to match a signed owner token.
 */
export function decodeCookieValue(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}
