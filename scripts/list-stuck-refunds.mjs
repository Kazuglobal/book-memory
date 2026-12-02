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

import { PrismaClient } from "@prisma/client";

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
      where: {
        OR: [
          { status: "paid_generation_failed" },
          { status: "paid", plan: { not: "free" }, book: { is: { status: { in: ["partial", "failed"] }, pages: { some: { imageStatus: { in: ["failed", "pending"] } } } } } },
        ],
      },
      orderBy: { createdAt: "asc" },
      select: {
        id: true,
        status: true,
        email: true,
        plan: true,
        amountYen: true,
        stripeSessionId: true,
        stripePaymentIntent: true,
        createdAt: true,
      },
    });

    // No payment_intent on record => no automatic refund is possible; an
    // operator must refund the charge from the Stripe dashboard by session id.
    const manual = stuck.filter((p) => p.status === "paid" || !p.stripePaymentIntent);
    // Has a payment_intent => the daily cron will keep retrying automatically;
    // listed so an operator can refund sooner if Stripe has been down a while.
    const autoRetry = stuck.filter((p) => p.status === "paid_generation_failed" && p.stripePaymentIntent);

    if (args.json) {
      process.stdout.write(
        JSON.stringify(
          { total: stuck.length, manualRequired: manual, autoRetryable: autoRetry },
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
        "  Refund these in the Stripe dashboard by session id, then update status."
      );
      for (const p of manual) {
        console.log(
          `  - ${p.id}  ${p.stripeSessionId}  ${p.plan}  ¥${p.amountYen}  ${p.email}  (${ageDays(p.createdAt)}d old)`
        );
      }
    }
    console.log("");

    console.log(`== Auto-retryable (cron will keep trying): ${autoRetry.length} ==`);
    if (autoRetry.length === 0) {
      console.log("  (none)");
    } else {
      for (const p of autoRetry) {
        console.log(
          `  - ${p.id}  pi=${p.stripePaymentIntent}  ${p.plan}  ¥${p.amountYen}  (${ageDays(p.createdAt)}d old)`
        );
      }
    }
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
