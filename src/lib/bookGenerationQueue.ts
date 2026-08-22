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
 * Enqueue a paid-book generation job. Missing queues are a hard failure on
 * Cloudflare; silently falling back to `after()` would reintroduce the
 * short-lived request problem this queue is intended to prevent.
 */
export async function enqueueBookGenerationJob(
  job: BookGenerationQueueJob
): Promise<void> {
  const queue = getBookGenerationQueue();
  if (!queue) {
    throw new Error("Cloudflare binding BOOK_GENERATION_QUEUE is unavailable");
  }
  await queue.send(job);
}
