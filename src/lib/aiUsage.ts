// App-observed Gemini SDK attempts. No prompts, claims, images or user IDs.
export type GeminiUsageOperation = "text" | "image_review" | "image_generation";

export function jstDay(date: Date): string {
  return new Date(date.getTime() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

const TELEMETRY_TIMEOUT_MS = 750;
let lastWarningAt = -Infinity;

function warnTelemetryUnavailable() {
  if (Date.now() - lastWarningAt < 60_000) return;
  lastWarningAt = Date.now();
  // Never include the error, which may include raw SQL or binding details.
  console.warn("[aiUsage] Gemini rollup unavailable; API counts may be incomplete.");
}

async function recordAttempt(
  operation: GeminiUsageOperation,
  model: string,
  observedAt: Date,
  succeeded: boolean
): Promise<void> {
  const day = jstDay(observedAt);
  const firstObservedAt = observedAt.toISOString();
  const { prisma } = await import("./prisma");
  // Both the Node SQLite implementation and the Cloudflare D1 adapter use
  // SQLite. Atomic arithmetic is needed when multiple pages finish together.
  await prisma.$executeRaw`
    INSERT INTO "AiApiDailyUsage" ("day", "provider", "model", "operation", "succeeded", "failed", "firstObservedAt")
    VALUES (${day}, 'gemini', ${model}, ${operation}, ${succeeded ? 1 : 0}, ${succeeded ? 0 : 1}, ${firstObservedAt})
    ON CONFLICT ("day", "provider", "model", "operation") DO UPDATE SET
      "succeeded" = "AiApiDailyUsage"."succeeded" + excluded."succeeded",
      "failed" = "AiApiDailyUsage"."failed" + excluded."failed",
      "firstObservedAt" = MIN("AiApiDailyUsage"."firstObservedAt", excluded."firstObservedAt")
  `;
}

/**
 * Scope this around each application-visible invocation of the provider SDK.
 * Quota checks must be outside. An SDK-resolved response can still fail later
 * validation; SDK-internal retransmits and calls lost to a crash aren't counted.
 */
export async function trackGeminiAttempt<T>(
  operation: GeminiUsageOperation,
  model: string,
  perform: () => Promise<T>
): Promise<T> {
  const observedAt = new Date();
  let succeeded = false;
  try {
    const result = await perform();
    succeeded = true;
    return result;
  } finally {
    // The original success or exception always wins, including if this DB
    // table isn't deployed yet or a write gets stuck.
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        recordAttempt(operation, model, observedAt, succeeded).catch(warnTelemetryUnavailable),
        new Promise<void>((resolve) => {
          timer = setTimeout(() => {
            warnTelemetryUnavailable();
            resolve();
          }, TELEMETRY_TIMEOUT_MS);
        }),
      ]);
    } finally {
      if (timer !== undefined) clearTimeout(timer);
    }
  }
}
