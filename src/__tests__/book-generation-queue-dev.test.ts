// 2026-09-30: `next dev` has the queue *producer* binding but nothing consumes
// it (the consumer is custom-worker.ts, which only runs in workerd). A paid
// book therefore never started and was failed + refunded 12 minutes later.
// In development the job now runs in-process; production still uses the queue.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BookGenerationQueueJob } from "@/lib/bookGenerationQueue";

const mocks = vi.hoisted(() => ({
  send: vi.fn(),
  env: null as { BOOK_GENERATION_QUEUE?: { send: (job: unknown) => Promise<unknown> } } | null,
  processBookGenerationQueueJob: vi.fn(),
  markBookGenerationFailed: vi.fn(),
}));

vi.mock("@/lib/cloudflare", () => ({
  getCloudflareEnv: () => mocks.env,
}));

vi.mock("@/lib/processPayment", () => ({
  processBookGenerationQueueJob: mocks.processBookGenerationQueueJob,
  markBookGenerationFailed: mocks.markBookGenerationFailed,
}));

const job: BookGenerationQueueJob = {
  type: "generate",
  paymentId: "clxpaymentabcdefghijklmn",
  bookId: "clxbookidvalidabcde12345",
  interviewId: "clxinterviewabcdefghij",
  shelfId: null,
  sourceBookId: null,
  illustrationStyle: "watercolor",
  pageCount: 4,
  locale: "ja",
  pageStart: 0,
  pageEnd: 3,
};

/** Lets the detached in-process job (dynamic import + promise chain) settle. */
async function settle() {
  await vi.waitFor(() => {
    expect(mocks.processBookGenerationQueueJob).toHaveBeenCalled();
  });
  await new Promise((resolve) => setTimeout(resolve, 0));
}

describe("enqueueBookGenerationJob", () => {
  beforeEach(() => {
    mocks.send.mockReset().mockResolvedValue(undefined);
    mocks.processBookGenerationQueueJob.mockReset().mockResolvedValue(undefined);
    mocks.markBookGenerationFailed.mockReset().mockResolvedValue(undefined);
    mocks.env = { BOOK_GENERATION_QUEUE: { send: mocks.send } };
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("runs the job in-process in development instead of sending it to a queue nobody consumes", async () => {
    vi.stubEnv("NODE_ENV", "development");
    const { enqueueBookGenerationJob } = await import("@/lib/bookGenerationQueue");

    await enqueueBookGenerationJob(job);
    await settle();

    expect(mocks.send).not.toHaveBeenCalled();
    expect(mocks.processBookGenerationQueueJob).toHaveBeenCalledWith(job);
    expect(mocks.markBookGenerationFailed).not.toHaveBeenCalled();
  });

  it("does not make the caller wait for the whole generation in development", async () => {
    vi.stubEnv("NODE_ENV", "development");
    let finish: () => void = () => {};
    mocks.processBookGenerationQueueJob.mockReturnValue(
      new Promise<void>((resolve) => {
        finish = resolve;
      })
    );
    const { enqueueBookGenerationJob } = await import("@/lib/bookGenerationQueue");

    // Resolves although the job is still running.
    await enqueueBookGenerationJob(job);
    finish();
  });

  it("fails and refunds the book right away when the in-process job throws", async () => {
    vi.stubEnv("NODE_ENV", "development");
    mocks.processBookGenerationQueueJob.mockRejectedValue(new Error("Gemini is down"));
    const { enqueueBookGenerationJob } = await import("@/lib/bookGenerationQueue");

    await enqueueBookGenerationJob(job);
    await settle();

    expect(mocks.markBookGenerationFailed).toHaveBeenCalledWith(job.paymentId, job.bookId);
  });

  it("still sends the job to the Cloudflare Queue outside development", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const { enqueueBookGenerationJob } = await import("@/lib/bookGenerationQueue");

    await enqueueBookGenerationJob(job);

    expect(mocks.send).toHaveBeenCalledWith(job);
    expect(mocks.processBookGenerationQueueJob).not.toHaveBeenCalled();
  });

  it("still treats a missing queue binding as a hard failure outside development", async () => {
    vi.stubEnv("NODE_ENV", "production");
    mocks.env = {};
    const { enqueueBookGenerationJob } = await import("@/lib/bookGenerationQueue");

    await expect(enqueueBookGenerationJob(job)).rejects.toThrow(
      "Cloudflare binding BOOK_GENERATION_QUEUE is unavailable"
    );
  });
});
