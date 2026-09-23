// Review 2026-09-02, A-1: /api/internal/* is only ever invoked in-process by
// the Worker's queue() handler (handler.fetch). custom-worker.ts uses this to
// return 404 for every public request that could reach those routes.
const INTERNAL_ONLY_PREFIX = "/api/internal/";

export function isInternalOnlyPath(url: string): boolean {
  try {
    const raw = new URL(url).pathname;
    // Match anything the router could normalise to /api/internal: case,
    // duplicate slashes, and percent-encoding.
    const candidates = [raw];
    try {
      candidates.push(decodeURIComponent(raw));
    } catch {
      return true;
    }
    return candidates.some((candidate) => {
      const pathname = candidate.replace(/\/{2,}/g, "/").toLowerCase();
      return (
        pathname === INTERNAL_ONLY_PREFIX.slice(0, -1) ||
        pathname.startsWith(INTERNAL_ONLY_PREFIX)
      );
    });
  } catch {
    return true;
  }
}
