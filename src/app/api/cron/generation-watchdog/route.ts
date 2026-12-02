import { NextResponse } from "next/server";
import { isCronAuthorized } from "@/lib/cronAuth";
import { runGenerationWatchdog } from "@/lib/generationWatchdog";
import {
  flushPendingAssetDeletions,
  type FlushPendingAssetDeletionsResult,
} from "@/lib/pendingAssetDeletion";

// Review 2026-09-02, I-1: recover or fail + refund paid books whose queue
// chain was lost, without waiting for the owner to reopen /generate.
// Scheduled every 10 minutes from custom-worker.ts (CRON_ROUTES).
// Also drains PendingAssetDeletion so private R2 uploads that failed immediate
// deletion are retried automatically until removed.
export const dynamic = "force-dynamic";
export const maxDuration = 300;

async function handle(request: Request): Promise<Response> {
  if (!isCronAuthorized(request, "the generation watchdog")) {
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }

  try {
    const result = await runGenerationWatchdog();
    let pendingAssetDeletions: FlushPendingAssetDeletionsResult | null = null;
    try {
      pendingAssetDeletions = await flushPendingAssetDeletions();
    } catch (error) {
      console.error(
        "[ALERT][pending_asset_deletion_flush_error] Failed to drain pending R2 asset deletions",
        error
      );
    }
    return NextResponse.json({
      success: true,
      data: {
        ...result,
        pendingAssetDeletions,
      },
    });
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
