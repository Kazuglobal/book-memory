import { NextResponse } from "next/server";
import { readJsonObject } from "@/lib/apiSecurity";
import { prisma } from "@/lib/prisma";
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
 * bundle. It is not public API: custom-worker.ts returns 404 for every public
 * /api/internal/* request, and the constant-time CRON_SECRET gate remains as
 * defence in depth (and for local `next dev`).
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
        // Review 2026-09-02, A-1: never let a job pair an unrelated book with
        // someone else's payment — that would fail one book and refund another.
        const payment = await prisma.payment.findUnique({
          where: { id: job.paymentId },
          select: { bookId: true },
        });
        if (payment?.bookId !== job.bookId) {
          console.error(
            `[ALERT][book_generation_force_failure_mismatch] paymentId=${job.paymentId} bookId=${job.bookId}`
          );
          return new Response(null, { status: 204 });
        }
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
