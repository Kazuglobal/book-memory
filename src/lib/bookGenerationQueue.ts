import type { IllustrationStyle } from "./constants";
import type { SupportedLocale } from "./i18n";
import { getCloudflareEnv } from "./cloudflare";

/**
 * A paid book is prepared by a Cloudflare Queue consumer instead of relying on
 * Next's `after()` lifetime. Queue deliveries are at-least-once, so the
 * consumer must treat every field as a job hint and resume from the D1 state.
 */
export type BookGenerationQueueJob = {
  type: "generate";
  paymentId: string;
  bookId: string;
  interviewId: string;
  shelfId: string | null;
  sourceBookId: string | null;
  illustrationStyle: IllustrationStyle;
  plan?: string;
  pageCount: number;
  locale: SupportedLocale;
  /** Inclusive start, exclusive end for bounded queue deliveries. */
  pageStart?: number;
  pageEnd?: number;
};

type QueueLike = {
  send(message: BookGenerationQueueJob): Promise<unknown>;
};

function getBookGenerationQueue(): QueueLike | null {
  const env = getCloudflareEnv() as (CloudflareEnv & {
    BOOK_GENERATION_QUEUE?: QueueLike;
  }) | null;
  return env?.BOOK_GENERATION_QUEUE ?? null;
}

/**
 * `next dev` loads the queue *producer* binding (initOpenNextCloudflareForDev)
 * but nothing consumes it: the consumer is custom-worker.ts `queue()`, which
 * only exists in workerd (staging, production, `npm run preview`). A job sent
 * there is never processed, so the book sat in "generating" until the watchdog
 * failed and refunded it 12 minutes later.
 *
 * In development the job therefore runs in this process, detached, the way
 * the queue consumer would run it. A failure fails + refunds the book at once
 * (there are no queue retries here). The import is dynamic because
 * processPayment.ts imports this module.
 */
function runBookGenerationJobInProcess(job: BookGenerationQueueJob): void {
  void import("./processPayment")
    .then(async ({ processBookGenerationQueueJob, markBookGenerationFailed }) => {
      try {
        await processBookGenerationQueueJob(job);
      } catch (error) {
        console.error("[DEV_GENERATION] in-process book generation failed:", error);
        await markBookGenerationFailed(job.paymentId, job.bookId);
      }
    })
    .catch((error: unknown) => {
      console.error("[DEV_GENERATION] could not fail the book after an error:", error);
    });
}

/**
 * Enqueue a paid-book generation job. Missing queues are a hard failure on
 * Cloudflare; silently falling back to `after()` would reintroduce the
 * short-lived request problem this queue is intended to prevent.
 */
export async function enqueueBookGenerationJob(
  job: BookGenerationQueueJob
): Promise<void> {
  if (process.env.NODE_ENV === "development") {
    runBookGenerationJobInProcess(job);
    return;
  }

  const queue = getBookGenerationQueue();
  if (!queue) {
    throw new Error("Cloudflare binding BOOK_GENERATION_QUEUE is unavailable");
  }
  await queue.send(job);
}
