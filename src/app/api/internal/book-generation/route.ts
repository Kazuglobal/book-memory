import { NextResponse } from "next/server";
import { readJsonObject } from "@/lib/apiSecurity";
import { isCronAuthorized } from "@/lib/cronAuth";
import {
  markBookGenerationFailed,
  processBookGenerationQueueJob,
} from "@/lib/processPayment";
import type { BookGenerationQueueJob } from "@/lib/bookGenerationQueue";

export const dynamic = "force-dynamic";
export const maxDuration = 600;

/**
 * Internal bridge from the Cloudflare Queue event to the OpenNext server
 * bundle. It is not public API: the same constant-time CRON_SECRET gate used
 * by scheduled money-path routes is required.
 */
export async function POST(request: Request): Promise<Response> {
  if (!isCronAuthorized(request, "book generation queue")) {
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }

  const body = await readJsonObject(request);
  const job = body.job as BookGenerationQueueJob;
  const attempts = typeof body.attempts === "number" ? body.attempts : 1;

  try {
    await processBookGenerationQueueJob(job);
    return new Response(null, { status: 204 });
  } catch (error) {
    console.error("[ALERT][book_generation_queue_failed]", error);

    if (body.forceFailure === true && attempts >= 5) {
      if (
        typeof job?.paymentId === "string" &&
        typeof job?.bookId === "string"
      ) {
        await markBookGenerationFailed(job.paymentId, job.bookId);
      }
      return new Response(null, { status: 204 });
    }

    return NextResponse.json(
      { success: false, error: "Book generation retryable failure" },
      { status: 500 }
    );
  }
}
