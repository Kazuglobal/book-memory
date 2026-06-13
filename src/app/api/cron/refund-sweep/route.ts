import { NextResponse } from "next/server";
import { runRefundSweep } from "@/lib/refundSweep";
import { isCronAuthorized } from "@/lib/cronAuth";

// Audit H-3 (Phase 1): daily recovery queue for refunds stuck in
// "paid_generation_failed". Scheduled via vercel.json crons. Authorization is
// the shared CRON_SECRET bearer gate (see cronAuth).
export const dynamic = "force-dynamic";
export const maxDuration = 300;

async function handle(request: Request): Promise<Response> {
  if (!isCronAuthorized(request, "the refund sweep")) {
    return NextResponse.json(
      { success: false, error: "Unauthorized" },
      { status: 401 }
    );
  }

  try {
    const result = await runRefundSweep();
    return NextResponse.json({ success: true, data: result });
  } catch (error) {
    console.error("[ALERT][refund_sweep_error] Refund sweep crashed", error);
    return NextResponse.json(
      { success: false, error: "Refund sweep failed" },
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
