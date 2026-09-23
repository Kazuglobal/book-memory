#!/usr/bin/env node
// LEGACY (review 2026-09-02, P-1): on the Cloudflare stack the retention job
// runs inside the Worker as the daily /api/cron/redact-emails cron
// (src/lib/emailRetention.ts). This Node script only reaches a DATABASE_URL
// database and cannot touch D1; keep it for non-Cloudflare/local databases.
// Audit M-2: Payment.email had no retention limit — purchase emails lived
// forever even after books were deleted. This script redacts the email column
// on payments older than the retention window while keeping the payment row
// itself (amount/status/Stripe IDs) for bookkeeping.
// Audit D-2 (2026-07-07): ShelfPack.email (幹事まとめ払いの連絡先) is covered by
// the same retention window for the same reason.
//
// Usage:
//   node scripts/redact-old-payment-emails.mjs            # dry run (default 1095 days)
//   node scripts/redact-old-payment-emails.mjs --days 730 # dry run, custom window
//   node scripts/redact-old-payment-emails.mjs --apply    # actually redact
//
// NOTE: redacted payments can no longer be used for the email-based book
// recovery flow (/recover). Pick a window longer than the period you want
// customers to be able to self-recover purchases.

import { PrismaClient } from "@prisma/client";

const REDACTED_EMAIL = "redacted@retention.invalid";
const DEFAULT_RETENTION_DAYS = 1095; // 3 years

function parseArgs(argv) {
  const args = { apply: false, days: DEFAULT_RETENTION_DAYS };
  for (let i = 2; i < argv.length; i += 1) {
    if (argv[i] === "--apply") {
      args.apply = true;
    } else if (argv[i] === "--days") {
      const value = Number(argv[i + 1]);
      if (!Number.isInteger(value) || value < 30) {
        throw new Error("--days must be an integer >= 30");
      }
      args.days = value;
      i += 1;
    } else {
      throw new Error(`Unknown argument: ${argv[i]}`);
    }
  }
  return args;
}

async function main() {
  const { apply, days } = parseArgs(process.argv);
  const cutoff = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  const prisma = new PrismaClient();

  try {
    const where = {
      createdAt: { lt: cutoff },
      email: { not: REDACTED_EMAIL },
    };

    const paymentCandidates = await prisma.payment.count({ where });
    const shelfPackCandidates = await prisma.shelfPack.count({ where });
    console.log(
      `[redact-payment-emails] retention=${days}d cutoff=${cutoff.toISOString()} ` +
        `payment_candidates=${paymentCandidates} shelf_pack_candidates=${shelfPackCandidates}`
    );

    if (paymentCandidates === 0 && shelfPackCandidates === 0) {
      return;
    }

    if (!apply) {
      console.log("[redact-payment-emails] dry run — pass --apply to redact");
      return;
    }

    const paymentResult = await prisma.payment.updateMany({
      where,
      data: { email: REDACTED_EMAIL },
    });
    const shelfPackResult = await prisma.shelfPack.updateMany({
      where,
      data: { email: REDACTED_EMAIL },
    });
    console.log(
      `[redact-payment-emails] redacted payments=${paymentResult.count} shelf_packs=${shelfPackResult.count}`
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error("[redact-payment-emails] failed:", error);
  process.exitCode = 1;
});
