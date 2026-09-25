// Staging-only fault injection for verifying the partial-refund path end to
// end (docs/operations/partial-refund-staging-check.md). It is inert unless
// DEPLOYMENT_TIER is exactly "staging", and the Cloudflare runtime check
// refuses to start a production Worker that has the variable set at all.
const NONE: ReadonlySet<number> = new Set();

export const FORCE_IMAGE_FAILURE_ENV = "STAGING_FORCE_IMAGE_FAILURE_PAGES";

/** Page indices (0-based, comma separated in the env var) whose image must fail. */
export function getForcedImageFailurePages(): ReadonlySet<number> {
  const raw = process.env[FORCE_IMAGE_FAILURE_ENV]?.trim();
  if (!raw || process.env.DEPLOYMENT_TIER?.trim() !== "staging") return NONE;

  const pages = raw
    .split(",")
    .map((part) => Number(part.trim()))
    .filter((value) => Number.isInteger(value) && value >= 0);
  return new Set(pages);
}
