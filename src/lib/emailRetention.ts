import { CHECKOUT_CLAIM_TTL_MS } from "./bookOwnership";
import { prisma } from "./prisma";

// Review 2026-09-02, P-1: the retention promise (purchase emails kept for 3
// years) used to depend on scripts/redact-old-payment-emails.mjs, which opens
// a Node PrismaClient against DATABASE_URL and therefore cannot reach D1. This
// runs inside the Worker (D1-bound Prisma) from a daily cron instead.
//
// Only the email column is replaced; payment rows (amount/status/Stripe IDs)
// stay for bookkeeping. Redacted payments can no longer be recovered via the
// email-based /recover flow, which is why the window is long.

export const REDACTED_EMAIL = "redacted@retention.invalid";
export const EMAIL_RETENTION_DAYS = 1095; // 3 years
// Magic-link tokens are useless once expired; keep a short audit tail only.
export const RECOVERY_TOKEN_RETENTION_DAYS = 30;
// Unlinked payments that have reached a terminal status will never produce a Book.
const TERMINAL_UNLINKED_CLAIM_STATUSES = [
  "failed",
  "refunded",
  "paid_generation_failed",
  "paid_integrity_mismatch",
] as const;

export interface EmailRetentionResult {
  cutoff: string;
  payments: number;
  shelfPacks: number;
  recoveryTokens: number;
  expiredClaimTokens: number;
}

export async function redactExpiredEmails(
  now: number = Date.now()
): Promise<EmailRetentionResult> {
  const cutoff = new Date(now - EMAIL_RETENTION_DAYS * 24 * 60 * 60 * 1000);
  const where = { createdAt: { lt: cutoff }, email: { not: REDACTED_EMAIL } };

  const payments = await prisma.payment.updateMany({
    where,
    data: { email: REDACTED_EMAIL },
  });
  const shelfPacks = await prisma.shelfPack.updateMany({
    where,
    data: { email: REDACTED_EMAIL },
  });

  const recoveryTokens = await prisma.recoveryToken.deleteMany({
    where: {
      expiresAt: {
        lt: new Date(now - RECOVERY_TOKEN_RETENTION_DAYS * 24 * 60 * 60 * 1000),
      },
    },
  });

  // SUX-07: scrub checkout claim verifiers once a linked book's 6h claim window
  // has elapsed, or for unlinked rows confirmed terminal (never pending, because
  // Stripe retries live webhooks for up to 3 days and a delayed payment can still
  // create a book later).
  const claimCutoff = new Date(now - CHECKOUT_CLAIM_TTL_MS);
  const expiredClaimTokens = await prisma.payment.updateMany({
    where: {
      ownerClaimToken: { not: null },
      OR: [
        { book: { is: { createdAt: { lt: claimCutoff } } } },
        {
          bookId: null,
          status: { in: [...TERMINAL_UNLINKED_CLAIM_STATUSES] },
        },
        {
          bookId: null,
          status: "paid",
          createdAt: { lt: claimCutoff },
        },
      ],
    },
    data: { ownerClaimToken: null },
  });

  const result = {
    cutoff: cutoff.toISOString(),
    payments: payments.count,
    shelfPacks: shelfPacks.count,
    recoveryTokens: recoveryTokens.count,
    expiredClaimTokens: expiredClaimTokens.count,
  };
  console.info(
    `[EMAIL_RETENTION] cutoff=${result.cutoff} payments=${result.payments} ` +
      `shelfPacks=${result.shelfPacks} recoveryTokens=${result.recoveryTokens} ` +
      `expiredClaimTokens=${result.expiredClaimTokens}`
  );
  return result;
}
