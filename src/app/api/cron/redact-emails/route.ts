import { NextResponse } from "next/server";
import { isCronAuthorized } from "@/lib/cronAuth";
import { redactExpiredEmails } from "@/lib/emailRetention";

// Review 2026-09-02, P-1: daily email-retention job (3 years). Scheduled from
// custom-worker.ts (CRON_ROUTES); CRON_SECRET bearer gate like other crons.
export const dynamic = "force-dynamic";
export const maxDuration = 300;

async function handle(request: Request): Promise<Response> {
  if (!isCronAuthorized(request, "the email retention job")) {
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }

  try {
    const result = await redactExpiredEmails();
    return NextResponse.json({ success: true, data: result });
  } catch (error) {
    console.error("[ALERT][email_retention_error] Email retention job crashed", error);
    return NextResponse.json(
      { success: false, error: "Email retention job failed" },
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
