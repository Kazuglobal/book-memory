// The identifier Next.js attaches to an error thrown in a Server Component.
// Its message is stripped before it reaches the browser; the digest is what
// matches the server log, so it is the only detail an error page may show.
export function errorDigest(error: unknown): string | null {
  if (typeof error === "object" && error !== null && "digest" in error) {
    const { digest } = error as { digest?: unknown };
    return typeof digest === "string" && digest.length > 0 ? digest : null;
  }
  return null;
}
