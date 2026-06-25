// Audit M-8: Gemini has no built-in spend cap in this app — every interview
// turn, comment moderation, and book/image generation is a billable call.
// This guard meters total daily calls behind GEMINI_DAILY_CALL_LIMIT.
//
// Design notes:
// - Unset / 0 disables the guard (default), so nothing changes until ops
//   chooses a budget.
// - Uses the same Upstash-compatible REST store as rateLimit.ts when
//   configured; falls back to a per-process in-memory counter otherwise.
// - Unlike the security rate limiter, this is metering: store errors FAIL OPEN
//   (with an alert log) — a Redis hiccup must not take Gemini down.

const DAY_MS = 24 * 60 * 60 * 1000;

type QuotaState = {
  dayId: number;
  used: number;
};

let memoryState: QuotaState = { dayId: -1, used: 0 };
let alertedDayId = -1;

export class GeminiQuotaExceededError extends Error {
  constructor() {
    super("AI利用量が本日の上限に達しました。時間をおいて再度お試しください");
    this.name = "GeminiQuotaExceededError";
  }
}

function getDailyCallLimit(): number {
  const raw = process.env.GEMINI_DAILY_CALL_LIMIT?.trim();
  if (!raw) return 0;
  const parsed = Number(raw);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : 0;
}

function getSharedStore(): { url: string; token: string } | null {
  const url =
    process.env.KV_REST_API_URL ??
    process.env.UPSTASH_REDIS_REST_URL ??
    process.env.RATELIMIT_REDIS_REST_URL;
  const token =
    process.env.KV_REST_API_TOKEN ??
    process.env.UPSTASH_REDIS_REST_TOKEN ??
    process.env.RATELIMIT_REDIS_REST_TOKEN;

  if (!url || !token) return null;
  return { url: url.replace(/\/+$/, ""), token };
}

async function incrementSharedCounter(
  store: { url: string; token: string },
  dayId: number
): Promise<number> {
  const key = `gemini-quota:${dayId}`;
  const ttlSeconds = Math.ceil(DAY_MS / 1000) + 60;

  const response = await fetch(`${store.url}/pipeline`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${store.token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify([
      ["INCR", key],
      ["EXPIRE", key, ttlSeconds],
    ]),
  });

  if (!response.ok) {
    throw new Error(`Quota store returned ${response.status}`);
  }

  const results = (await response.json()) as Array<{ result?: unknown; error?: string }>;
  const used = Number(results[0]?.result);
  if (!Number.isFinite(used)) {
    throw new Error("Quota store returned a non-numeric counter");
  }
  return used;
}

function incrementMemoryCounter(dayId: number): number {
  if (memoryState.dayId !== dayId) {
    memoryState = { dayId, used: 0 };
  }
  memoryState = { ...memoryState, used: memoryState.used + 1 };
  return memoryState.used;
}

export async function consumeGeminiQuota(): Promise<void> {
  const limit = getDailyCallLimit();
  if (limit === 0) return;

  const dayId = Math.floor(Date.now() / DAY_MS);
  let used: number;

  const store = getSharedStore();
  if (store) {
    try {
      used = await incrementSharedCounter(store, dayId);
    } catch (error) {
      // Metering, not security: fail open so a store hiccup cannot take
      // Gemini (and therefore paid generation) down.
      console.error("[geminiQuota] Quota store unavailable; allowing call", error);
      return;
    }
  } else {
    used = incrementMemoryCounter(dayId);
  }

  if (used > limit) {
    if (alertedDayId !== dayId) {
      alertedDayId = dayId;
      console.error(
        `[ALERT][gemini_quota_exceeded] Daily Gemini call limit reached ` +
          `(limit=${limit}). Further AI calls are rejected until the next UTC day.`
      );
    }
    throw new GeminiQuotaExceededError();
  }
}

export function resetGeminiQuotaForTests(): void {
  memoryState = { dayId: -1, used: 0 };
  alertedDayId = -1;
}
