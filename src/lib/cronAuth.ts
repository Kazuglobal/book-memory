// Shared authorization gate for scheduled cron endpoints (audit H-3 / Phase 2).
// Vercel attaches "Authorization: Bearer ${CRON_SECRET}" to scheduled
// invocations when CRON_SECRET is set; we require it so money-path crons
// (refund sweep, Stripe reconciliation) can't be triggered anonymously.

import { timingSafeEqual } from "node:crypto";

// Constant-time string compare so the secret check cannot be probed byte-by-byte
// via response-timing. Mirrors matchesOwnershipToken() in ownershipSigning.ts:
// the length pre-check leaks only the length (not the secret bytes).
function constantTimeEquals(a: string, b: string): boolean {
  const bufferA = Buffer.from(a);
  const bufferB = Buffer.from(b);
  if (bufferA.length !== bufferB.length) {
    return false;
  }
  return timingSafeEqual(bufferA, bufferB);
}

function isProductionLike(): boolean {
  return (
    process.env.NODE_ENV === "production" ||
    process.env.VERCEL_ENV === "production"
  );
}

/**
 * Returns true when the request is allowed to run the named cron job.
 *
 * - With CRON_SECRET set: requires an exact "Bearer <secret>" Authorization
 *   header (what Vercel cron sends).
 * - Without CRON_SECRET: fail-closed in production (logs
 *   [ALERT][cron_misconfigured] and returns false); allowed in dev so the
 *   endpoint stays testable without extra setup.
 */
export function isCronAuthorized(request: Request, jobName: string): boolean {
  const cronSecret = process.env.CRON_SECRET?.trim();
  if (!cronSecret) {
    if (isProductionLike()) {
      console.error(
        `[ALERT][cron_misconfigured] CRON_SECRET is not set; refusing to run ${jobName}.`
      );
      return false;
    }
    return true;
  }

  const header = request.headers.get("authorization") ?? "";
  return constantTimeEquals(header, `Bearer ${cronSecret}`);
}
