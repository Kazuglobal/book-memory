import { NextResponse } from "next/server";
import { isCronAuthorized } from "@/lib/cronAuth";
import { runGenerationWatchdog } from "@/lib/generationWatchdog";

// Review 2026-09-02, I-1: recover or fail + refund paid books whose queue
// chain was lost, without waiting for the owner to reopen /generate.
// Scheduled every 10 minutes from custom-worker.ts (CRON_ROUTES).
export const dynamic = "force-dynamic";
export const maxDuration = 300;

async function handle(request: Request): Promise<Response> {
  if (!isCronAuthorized(request, "the generation watchdog")) {
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }

  try {
    const result = await runGenerationWatchdog();
    return NextResponse.json({ success: true, data: result });
  } catch (error) {
    console.error("[ALERT][generation_watchdog_error] Watchdog crashed", error);
    return NextResponse.json(
      { success: false, error: "Generation watchdog failed" },
      { status: 500 }
    );
  }
}

export async function GET(request: Request): Promise<Response> {
  return handle(request);
}

export async function POST(request: Request): Promise<Response> {
  return handle(request);
}
