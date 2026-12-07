#!/usr/bin/env node
// Audit H-3 (Phase 1): operational visibility for refunds stuck in
// "paid_generation_failed" — payments where money was taken but generation
// failed AND the refund never completed.
//
// This script is READ-ONLY. It never touches Stripe or the database. Automatic
// retries are handled by the daily cron (/api/cron/refund-sweep); this tool is
// for an operator answering "what is still stuck, and which ones need me to act
// in the Stripe dashboard?" — see docs/operations/refund-recovery-runbook.md.
//
// Usage:
//   node scripts/list-stuck-refunds.mjs            # list all stuck payments
//   node scripts/list-stuck-refunds.mjs --json     # machine-readable output

import path from "node:path";
import { pathToFileURL } from "node:url";
import { PrismaClient } from "@prisma/client";

// Free mini-books took no payment, so a "paid" free row is never a refund to chase.
export const STUCK_REFUND_WHERE = {
  OR: [
    { status: "paid_generation_failed" },
    { status: "paid", plan: { not: "free" }, refundReviewStatus: "required" },
    {
      status: "paid",
      plan: { not: "free" },
      refundReviewStatus: { not: "resolved" },
      book: {
        is: {
          status: { in: ["partial", "failed"] },
          pages: { some: { imageStatus: { in: ["failed", "pending"] } } },
        },
      },
    },
  ],
};

export const STUCK_REFUND_SELECT = {
  id: true,
  status: true,
  refundReviewStatus: true,
  email: true,
  plan: true,
  amountYen: true,
  shelfPackId: true,
  stripeSessionId: true,
  stripePaymentIntent: true,
  createdAt: true,
};

export function classifyStuckRefunds(stuck) {
  // A free mini-book took no payment, so there is nothing to refund. The daily
  // sweep moves such a row to "failed" (refund.ts retryRefundForFailedPayment,
  // same condition). Listing it as manual would tell an operator to refund it.
  const isFreeNoCharge = (p) =>
    p.status === "paid_generation_failed" &&
    p.plan === "free" &&
    p.amountYen === 0 &&
    !p.stripePaymentIntent;
  const isAutoRetryable = (p) =>
    p.status === "paid_generation_failed" &&
    (Boolean(p.stripePaymentIntent) || (Boolean(p.shelfPackId) && p.amountYen === 0));
  const rest = stuck.filter((p) => !isFreeNoCharge(p));
  return {
    manual: rest.filter((p) => !isAutoRetryable(p)),
    autoRetry: rest.filter(isAutoRetryable),
    freeNoCharge: stuck.filter(isFreeNoCharge),
  };
}

function parseArgs(argv) {
  const args = { json: false };
  for (let i = 2; i < argv.length; i += 1) {
    if (argv[i] === "--json") {
      args.json = true;
    } else {
      throw new Error(`Unknown argument: ${argv[i]}`);
    }
  }
  return args;
}

function ageDays(createdAt) {
  return Math.floor((Date.now() - new Date(createdAt).getTime()) / 86_400_000);
}

async function main() {
  const args = parseArgs(process.argv);
  const prisma = new PrismaClient();

  try {
    const stuck = await prisma.payment.findMany({
      where: STUCK_REFUND_WHERE,
      orderBy: { createdAt: "asc" },
      select: STUCK_REFUND_SELECT,
    });

    const { manual, autoRetry, freeNoCharge } = classifyStuckRefunds(stuck);

    if (args.json) {
      process.stdout.write(
        JSON.stringify(
          {
            total: stuck.length,
            manualRequired: manual,
            autoRetryable: autoRetry,
            freeNoCharge,
          },
          null,
          2
        ) + "\n"
      );
      return;
    }

    console.log(`Refunds awaiting retry or review: ${stuck.length}`);
    console.log("");

    console.log(`== Manual review required (partial or no payment_intent): ${manual.length} ==`);
    if (manual.length === 0) {
      console.log("  (none)");
    } else {
      console.log(
        "  Refund card payments in Stripe by session id (or return held shelf-pack seats), then update status and refundReviewStatus='resolved'."
      );
      for (const p of manual) {
        const packInfo = p.shelfPackId ? `  pack=${p.shelfPackId}` : "";
        const reviewInfo = p.refundReviewStatus ? `  review=${p.refundReviewStatus}` : "";
        console.log(
          `  - ${p.id}  ${p.stripeSessionId}  ${p.plan}  ¥${p.amountYen}  ${p.email}${packInfo}${reviewInfo}  (${ageDays(p.createdAt)}d old)`
        );
      }
    }
    console.log("");

    console.log(`== Free mini-books (no payment; the daily sweep marks them failed): ${freeNoCharge.length} ==`);
    if (freeNoCharge.length === 0) {
      console.log("  (none)");
    } else {
      for (const p of freeNoCharge) {
        console.log(`  - ${p.id}  ${p.plan}  ¥${p.amountYen}  (${ageDays(p.createdAt)}d old)`);
      }
    }
    console.log("");

    console.log(`== Auto-retryable (cron will keep trying): ${autoRetry.length} ==`);
    if (autoRetry.length === 0) {
      console.log("  (none)");
    } else {
      for (const p of autoRetry) {
        const ref = p.stripePaymentIntent
          ? `pi=${p.stripePaymentIntent}`
          : `pack=${p.shelfPackId}`;
        console.log(
          `  - ${p.id}  ${ref}  ${p.plan}  ¥${p.amountYen}  (${ageDays(p.createdAt)}d old)`
        );
      }
    }
  } finally {
    await prisma.$disconnect();
  }
}

const isEntryPoint =
  typeof process.argv[1] === "string" &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isEntryPoint) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
