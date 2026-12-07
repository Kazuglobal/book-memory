// Audit M-8: Gemini calls are billable, including retries. Interview questions
// and free books have their own limits separate from GEMINI_DAILY_CALL_LIMIT.
//
// Hosted Cloudflare deployments use one atomic D1 row per UTC day. Local and
// legacy non-Cloudflare deployments retain the optional Redis/memory fallback.

import { getD1 } from "./cloudflare";
import { FREE_BOOK_DAILY_LIMIT_DEFAULT } from "./constants";

const DAY_MS = 24 * 60 * 60 * 1000;

type QuotaState = {
  dayId: number;
  used: number;
};

type GeminiQuotaBucket = "default" | "interview";

const memoryState: Record<GeminiQuotaBucket, QuotaState> = {
  default: { dayId: -1, used: 0 },
  interview: { dayId: -1, used: 0 },
};
const alertedDayId: Record<GeminiQuotaBucket, number> = { default: -1, interview: -1 };
let freeBookMemoryState: QuotaState = { dayId: -1, used: 0 };
let freeBookAlertedDayId = -1;

export class GeminiQuotaExceededError extends Error {
  constructor() {
    super("AI利用量が本日の上限に達しました。時間をおいて再度お試しください");
    this.name = "GeminiQuotaExceededError";
  }
}

export class FreeBookQuotaExceededError extends Error {
  constructor() {
    super("本日の無料ミニ絵本の上限に達しました。有料プランは引き続きご利用いただけます");
    this.name = "FreeBookQuotaExceededError";
  }
}

function getDailyCallLimit(bucket: GeminiQuotaBucket = "default"): number {
  const setting = bucket === "interview"
    ? "GEMINI_INTERVIEW_DAILY_CALL_LIMIT"
    : "GEMINI_DAILY_CALL_LIMIT";
  const raw = process.env[setting]?.trim();
  const hostedCloudflare =
    process.env.DEPLOYMENT_PLATFORM === "cloudflare" ||
    process.env.DEPLOYMENT_TIER === "staging" ||
    process.env.DEPLOYMENT_TIER === "production";
  if (!raw) {
    if (bucket === "interview") return 1000;
    if (hostedCloudflare) {
      throw new Error(`Hosted Cloudflare deployments require ${setting}`);
    }
    return 0;
  }
  const parsed = Number(raw);
  if (!Number.isSafeInteger(parsed) || parsed <= 0) {
    if (hostedCloudflare || bucket === "interview") {
      throw new Error(`${setting} must be a positive integer`);
    }
    return 0;
  }
  return parsed;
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

async function sharedCounterCommand(
  store: { url: string; token: string },
  commands: Array<Array<string | number>>
): Promise<number> {
  const response = await fetch(`${store.url}/pipeline`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${store.token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(commands),
  });

  if (!response.ok) {
    throw new Error(`Quota store returned ${response.status}`);
  }

  const results = (await response.json()) as Array<{ result?: unknown; error?: string }>;
  const value = results[0]?.result;
  const used = Number(value);
  if (results[0]?.error || value == null || !Number.isSafeInteger(used)) {
    throw new Error("Quota store returned a non-numeric counter");
  }
  return used;
}

function incrementMemoryCounter(dayId: number, bucket: GeminiQuotaBucket): number {
  const state = memoryState[bucket];
  if (state.dayId !== dayId) {
    state.dayId = dayId;
    state.used = 0;
  }
  return ++state.used;
}

async function consumeD1Counter(
  database: D1Database,
  dayId: number,
  limit: number,
  table: "GeminiDailyQuota" | "GeminiInterviewDailyQuota" | "FreeBookDailyQuota"
): Promise<number | null> {
  const row = await database
    .prepare(
      `INSERT INTO "${table}" ("dayId", "used", "updatedAt") VALUES (?, 1, ?) ` +
        'ON CONFLICT("dayId") DO UPDATE SET "used" = "used" + 1, "updatedAt" = excluded."updatedAt" ' +
        `WHERE "${table}"."used" < ? RETURNING "used"`
    )
    .bind(dayId, new Date().toISOString(), limit)
    .first<{ used: number }>();
  return row ? Number(row.used) : null;
}

function throwQuotaExceeded(dayId: number, limit: number, bucket: GeminiQuotaBucket): never {
  if (alertedDayId[bucket] !== dayId) {
    alertedDayId[bucket] = dayId;
    const alert = bucket === "interview" ? "gemini_interview_quota_exceeded" : "gemini_quota_exceeded";
    console.error(
      `[ALERT][${alert}] Daily Gemini call limit reached ` +
        `(limit=${limit}). Further ${bucket} AI calls are rejected until the next UTC day.`
    );
  }
  throw new GeminiQuotaExceededError();
}

export async function consumeGeminiQuota(bucket: GeminiQuotaBucket = "default"): Promise<void> {
  const limit = getDailyCallLimit(bucket);
  if (limit === 0) return;

  const dayId = Math.floor(Date.now() / DAY_MS);
  let used: number;

  const d1 = getD1();
  if (d1) {
    let d1Used: number | null;
    try {
      const table = bucket === "interview" ? "GeminiInterviewDailyQuota" : "GeminiDailyQuota";
      d1Used = await consumeD1Counter(d1, dayId, limit, table);
    } catch (error) {
      console.error("[ALERT][gemini_quota_store_failed] D1 quota check failed", error);
      throw new Error("AI quota could not be verified");
    }
    if (d1Used === null) throwQuotaExceeded(dayId, limit, bucket);
    return;
  }
  if (process.env.DEPLOYMENT_PLATFORM === "cloudflare") {
    throw new Error("Cloudflare Gemini quota requires the D1 DB binding");
  }

  const store = getSharedStore();
  if (store) {
    try {
      const prefix = bucket === "interview" ? "gemini-interview-quota" : "gemini-quota";
      const key = `${prefix}:${dayId}`;
      const ttlSeconds = Math.ceil(DAY_MS / 1000) + 60;
      used = await sharedCounterCommand(store, [["INCR", key], ["EXPIRE", key, ttlSeconds]]);
    } catch (error) {
      if (bucket === "interview") {
        console.error("[geminiQuota] Interview quota store unavailable", error);
        throw new Error("AI quota could not be verified");
      }
      // Metering, not security: fail open so a store hiccup cannot take
      // Gemini (and therefore paid generation) down.
      console.error("[geminiQuota] Quota store unavailable; allowing call", error);
      return;
    }
  } else {
    used = incrementMemoryCounter(dayId, bucket);
  }

  if (used > limit) throwQuotaExceeded(dayId, limit, bucket);
}

/**
 * Gemini calls one paid book needs beyond one image per page: book JSON,
 * moderation, cover prompt, cover image, plus slack for a retried page.
 */
const GEMINI_CALLS_PER_BOOK_OVERHEAD = 6;

async function readD1Used(database: D1Database, dayId: number): Promise<number> {
  const row = await database
    .prepare('SELECT "used" FROM "GeminiDailyQuota" WHERE "dayId" = ?')
    .bind(dayId)
    .first<{ used: number }>();
  return row ? Number(row.used) : 0;
}

/**
 * Review 2026-09-02, F-2: check *before taking payment* that today's Gemini
 * budget can still produce a whole book, so the quota never turns into a
 * "charged → generation failed → refund" round trip. Metering, not security:
 * an unreadable counter allows the purchase (the per-call guard still applies).
 */
export async function hasGeminiQuotaForBook(pageCount: number): Promise<boolean> {
  const limit = getDailyCallLimit();
  if (limit === 0) return true;
  const needed = pageCount + GEMINI_CALLS_PER_BOOK_OVERHEAD;
  const dayId = Math.floor(Date.now() / DAY_MS);

  const d1 = getD1();
  if (d1) {
    try {
      return (await readD1Used(d1, dayId)) + needed <= limit;
    } catch (error) {
      console.error("[geminiQuota] Could not read D1 quota; allowing purchase", error);
      return true;
    }
  }
  if (getSharedStore()) return true;
  const state = memoryState.default;
  const used = state.dayId === dayId ? state.used : 0;
  return used + needed <= limit;
}

export function isGeminiQuotaExceededError(error: unknown): boolean {
  return (
    error instanceof GeminiQuotaExceededError ||
    (error instanceof Error && error.name === "GeminiQuotaExceededError")
  );
}

export function isFreeBookQuotaExceededError(error: unknown): boolean {
  return (
    error instanceof FreeBookQuotaExceededError ||
    (error instanceof Error && error.name === "FreeBookQuotaExceededError")
  );
}

export function getFreeBookDailyLimit(): number {
  const raw = process.env.FREE_BOOK_DAILY_LIMIT?.trim();
  if (!raw) {
    return FREE_BOOK_DAILY_LIMIT_DEFAULT;
  }
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    const hostedCloudflare =
      process.env.DEPLOYMENT_PLATFORM === "cloudflare" ||
      process.env.DEPLOYMENT_TIER === "staging" ||
      process.env.DEPLOYMENT_TIER === "production";
    if (hostedCloudflare) {
      throw new Error("FREE_BOOK_DAILY_LIMIT must be a positive integer");
    }
    return FREE_BOOK_DAILY_LIMIT_DEFAULT;
  }
  return parsed;
}

async function readD1FreeBookUsed(database: D1Database, dayId: number): Promise<number> {
  const row = await database
    .prepare('SELECT "used" FROM "FreeBookDailyQuota" WHERE "dayId" = ?')
    .bind(dayId)
    .first<{ used: number }>();
  return row ? Number(row.used) : 0;
}

async function decrementD1FreeBookCounter(
  database: D1Database,
  dayId: number
): Promise<void> {
  await database
    .prepare(
      'UPDATE "FreeBookDailyQuota" SET "used" = "used" - 1, "updatedAt" = ? ' +
        'WHERE "dayId" = ? AND "used" > 0'
    )
    .bind(new Date().toISOString(), dayId)
    .run();
}

const RESERVE_FREE_BOOK_SLOT = `
local used = tonumber(redis.call('GET', KEYS[1]) or '0')
if used >= tonumber(ARGV[1]) then return 0 end
redis.call('SET', KEYS[1], math.max(used, 0) + 1, 'EX', ARGV[2])
return 1
`;

const RELEASE_FREE_BOOK_SLOT = `
local used = tonumber(redis.call('GET', KEYS[1]) or '0')
if used > 0 then return redis.call('DECR', KEYS[1]) end
return 0
`;

/** Only the request that acquired a slot can return it, at most once. */
function onceReleaseFreeBookSlot(release: () => Promise<unknown>): () => Promise<void> {
  let released = false;
  return async () => {
    if (released) return;
    released = true;
    try {
      await release();
    } catch (error) {
      console.error("[freeBookQuota] Failed to release slot", error);
    }
  };
}

function throwFreeBookQuotaExceeded(dayId: number, limit: number): never {
  if (freeBookAlertedDayId !== dayId) {
    freeBookAlertedDayId = dayId;
    console.error(
      `[ALERT][free_book_quota_exceeded] Daily free book limit reached ` +
        `(limit=${limit}). Further free 2-page books are paused until the next UTC day; paid plans remain open.`
    );
  }
  throw new FreeBookQuotaExceededError();
}

/**
 * Atomically claims a free book slot and returns its rollback. A rollback is
 * only for failures before generation starts and keeps the original UTC day
 * and counter backend even if the request crosses midnight.
 */
export async function reserveFreeBookDailyQuota(): Promise<() => Promise<void>> {
  const limit = getFreeBookDailyLimit();
  const dayId = Math.floor(Date.now() / DAY_MS);

  const d1 = getD1();
  if (d1) {
    let d1Used: number | null;
    try {
      d1Used = await consumeD1Counter(d1, dayId, limit, "FreeBookDailyQuota");
    } catch (error) {
      console.error("[ALERT][free_book_quota_store_failed] D1 free quota check failed", error);
      throw new Error("Free book quota could not be verified");
    }
    if (d1Used === null) throwFreeBookQuotaExceeded(dayId, limit);
    return onceReleaseFreeBookSlot(() => decrementD1FreeBookCounter(d1, dayId));
  }
  if (process.env.DEPLOYMENT_PLATFORM === "cloudflare") {
    throw new Error("Cloudflare free book quota requires the D1 DB binding");
  }

  const store = getSharedStore();
  if (store) {
    const key = `free-book-quota:${dayId}`;
    const ttlSeconds = Math.ceil(DAY_MS / 1000) + 60;
    let reserved: number;
    try {
      reserved = await sharedCounterCommand(store, [
        ["EVAL", RESERVE_FREE_BOOK_SLOT, 1, key, limit, ttlSeconds],
      ]);
    } catch (error) {
      console.error("[ALERT][free_book_quota_store_failed] Shared free quota check failed", error);
      throw new Error("Free book quota could not be verified");
    }
    if (reserved !== 1) throwFreeBookQuotaExceeded(dayId, limit);
    return onceReleaseFreeBookSlot(() =>
      sharedCounterCommand(store, [["EVAL", RELEASE_FREE_BOOK_SLOT, 1, key]])
    );
  }

  if (freeBookMemoryState.dayId !== dayId) {
    freeBookMemoryState = { dayId, used: 0 };
  }
  if (freeBookMemoryState.used >= limit) {
    throwFreeBookQuotaExceeded(dayId, limit);
  }
  freeBookMemoryState = { ...freeBookMemoryState, used: freeBookMemoryState.used + 1 };
  return onceReleaseFreeBookSlot(async () => {
    if (freeBookMemoryState.dayId === dayId && freeBookMemoryState.used > 0) {
      freeBookMemoryState.used -= 1;
    }
  });
}

/** Read-only check for UI hints on /plan-select. */
export async function hasFreeBookDailyQuota(): Promise<boolean> {
  const limit = getFreeBookDailyLimit();
  const dayId = Math.floor(Date.now() / DAY_MS);
  const d1 = getD1();
  if (d1) {
    try {
      return (await readD1FreeBookUsed(d1, dayId)) < limit;
    } catch {
      return true;
    }
  }
  if (getSharedStore()) return true;
  const used = freeBookMemoryState.dayId === dayId ? freeBookMemoryState.used : 0;
  return used < limit;
}

export function resetGeminiQuotaForTests(): void {
  memoryState.default = { dayId: -1, used: 0 };
  memoryState.interview = { dayId: -1, used: 0 };
  alertedDayId.default = -1;
  alertedDayId.interview = -1;
  freeBookMemoryState = { dayId: -1, used: 0 };
  freeBookAlertedDayId = -1;
}
