import { NextResponse } from "next/server";
import { runStripeReconciliation } from "@/lib/stripeReconcile";
import { isCronAuthorized } from "@/lib/cronAuth";

// Audit (Phase 2): weekly job reconciling Payment.status against Stripe's actual
// refund state. Scheduled via vercel.json crons; same CRON_SECRET bearer gate
// as the refund sweep (see cronAuth).
export const dynamic = "force-dynamic";
export const maxDuration = 300;

async function handle(request: Request): Promise<Response> {
  if (!isCronAuthorized(request, "the Stripe reconciliation")) {
    return NextResponse.json(
      { success: false, error: "Unauthorized" },
      { status: 401 }
    );
  }

  try {
    const result = await runStripeReconciliation();
    return NextResponse.json({ success: true, data: result });
  } catch (error) {
    console.error(
      "[ALERT][stripe_reconcile_error] Reconciliation crashed",
      error
    );
    return NextResponse.json(
      { success: false, error: "Stripe reconciliation failed" },
      { status: 500 }
    );
  }
}

// Vercel cron issues GET; POST supported for manual/operator triggering.
export async function GET(request: Request): Promise<Response> {
  return handle(request);
}

export async function POST(request: Request): Promise<Response> {
  return handle(request);
}
