/** Public requests must never reach legacy customer-image static assets. */
export function isPrivateAssetPath(url: string): boolean {
  try {
    const raw = new URL(url).pathname;
    const decoded = decodeURIComponent(raw).replace(/\\/g, "/");
    return [raw, decoded].some((candidate) => {
      const pathname = new URL(candidate.replace(/\/{2,}/g, "/"), "https://local.invalid")
        .pathname.toLowerCase();
      return ["/books", "/interviews"].some(
        (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
      );
    });
  } catch {
    return true;
  }
}
