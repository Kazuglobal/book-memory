// Audit M-8: Gemini has no built-in spend cap in this app — every interview
// turn, comment moderation, and book/image generation is a billable call.
// This guard meters total daily calls behind GEMINI_DAILY_CALL_LIMIT.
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

let memoryState: QuotaState = { dayId: -1, used: 0 };
let alertedDayId = -1;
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

function getDailyCallLimit(): number {
  const raw = process.env.GEMINI_DAILY_CALL_LIMIT?.trim();
  const hostedCloudflare =
    process.env.DEPLOYMENT_PLATFORM === "cloudflare" ||
    process.env.DEPLOYMENT_TIER === "staging" ||
    process.env.DEPLOYMENT_TIER === "production";
  if (!raw) {
    if (hostedCloudflare) {
      throw new Error("Hosted Cloudflare deployments require GEMINI_DAILY_CALL_LIMIT");
    }
    return 0;
  }
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    if (hostedCloudflare) {
      throw new Error("GEMINI_DAILY_CALL_LIMIT must be a positive integer");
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

async function consumeD1Counter(
  database: D1Database,
  dayId: number,
  limit: number
): Promise<number | null> {
  const row = await database
    .prepare(
      'INSERT INTO "GeminiDailyQuota" ("dayId", "used", "updatedAt") VALUES (?, 1, ?) ' +
        'ON CONFLICT("dayId") DO UPDATE SET "used" = "used" + 1, "updatedAt" = excluded."updatedAt" ' +
        'WHERE "GeminiDailyQuota"."used" < ? RETURNING "used"'
    )
    .bind(dayId, new Date().toISOString(), limit)
    .first<{ used: number }>();
  return row ? Number(row.used) : null;
}

function throwQuotaExceeded(dayId: number, limit: number): never {
  if (alertedDayId !== dayId) {
    alertedDayId = dayId;
    console.error(
      `[ALERT][gemini_quota_exceeded] Daily Gemini call limit reached ` +
        `(limit=${limit}). Further AI calls are rejected until the next UTC day.`
    );
  }
  throw new GeminiQuotaExceededError();
}

export async function consumeGeminiQuota(): Promise<void> {
  const limit = getDailyCallLimit();
  if (limit === 0) return;

  const dayId = Math.floor(Date.now() / DAY_MS);
  let used: number;

  const d1 = getD1();
  if (d1) {
    let d1Used: number | null;
    try {
      d1Used = await consumeD1Counter(d1, dayId, limit);
    } catch (error) {
      console.error("[ALERT][gemini_quota_store_failed] D1 quota check failed", error);
      throw new Error("AI quota could not be verified");
    }
    if (d1Used === null) throwQuotaExceeded(dayId, limit);
    return;
  }
  if (process.env.DEPLOYMENT_PLATFORM === "cloudflare") {
    throw new Error("Cloudflare Gemini quota requires the D1 DB binding");
  }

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

  if (used > limit) throwQuotaExceeded(dayId, limit);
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
  const used = memoryState.dayId === dayId ? memoryState.used : 0;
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

async function consumeD1FreeBookCounter(
  database: D1Database,
  dayId: number,
  limit: number
): Promise<number | null> {
  const row = await database
    .prepare(
      'INSERT INTO "FreeBookDailyQuota" ("dayId", "used", "updatedAt") VALUES (?, 1, ?) ' +
        'ON CONFLICT("dayId") DO UPDATE SET "used" = "used" + 1, "updatedAt" = excluded."updatedAt" ' +
        'WHERE "FreeBookDailyQuota"."used" < ? RETURNING "used"'
    )
    .bind(dayId, new Date().toISOString(), limit)
    .first<{ used: number }>();
  return row ? Number(row.used) : null;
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

async function incrementSharedFreeBookCounter(
  store: { url: string; token: string },
  dayId: number
): Promise<number> {
  const key = `free-book-quota:${dayId}`;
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
    throw new Error(`Free quota store returned ${response.status}`);
  }

  const results = (await response.json()) as Array<{ result?: unknown; error?: string }>;
  const used = Number(results[0]?.result);
  if (!Number.isFinite(used)) {
    throw new Error("Free quota store returned a non-numeric counter");
  }
  return used;
}

async function decrementSharedFreeBookCounter(
  store: { url: string; token: string },
  dayId: number
): Promise<void> {
  const key = `free-book-quota:${dayId}`;
  await fetch(`${store.url}/pipeline`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${store.token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify([["DECR", key]]),
  });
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
 * A claimed free-book slot. Release exactly this slot: the UTC day is fixed at
 * claim time, so a failure after midnight gives back the day it came from and
 * never frees a slot on the next day (Codex review 2026-12-06).
 */
export interface FreeBookQuotaSlot {
  readonly dayId: number;
}

/**
 * Atomically claims one slot from the free-book-only daily cap (default 300/day).
 * Kept completely separate from GEMINI_DAILY_CALL_LIMIT so free spikes can
 * never block paying customers. Fails closed if the backing store errors.
 */
export async function consumeFreeBookDailyQuota(): Promise<FreeBookQuotaSlot> {
  const limit = getFreeBookDailyLimit();
  const dayId = Math.floor(Date.now() / DAY_MS);

  const d1 = getD1();
  if (d1) {
    let d1Used: number | null;
    try {
      d1Used = await consumeD1FreeBookCounter(d1, dayId, limit);
    } catch (error) {
      console.error("[ALERT][free_book_quota_store_failed] D1 free quota check failed", error);
      throw new Error("Free book quota could not be verified");
    }
    if (d1Used === null) throwFreeBookQuotaExceeded(dayId, limit);
    return { dayId };
  }
  if (process.env.DEPLOYMENT_PLATFORM === "cloudflare") {
    throw new Error("Cloudflare free book quota requires the D1 DB binding");
  }

  const store = getSharedStore();
  if (store) {
    let used: number;
    try {
      used = await incrementSharedFreeBookCounter(store, dayId);
    } catch (error) {
      console.error("[ALERT][free_book_quota_store_failed] Shared free quota check failed", error);
      throw new Error("Free book quota could not be verified");
    }
    if (used > limit) {
      await decrementSharedFreeBookCounter(store, dayId).catch(() => undefined);
      throwFreeBookQuotaExceeded(dayId, limit);
    }
    return { dayId };
  }

  if (freeBookMemoryState.dayId !== dayId) {
    freeBookMemoryState = { dayId, used: 0 };
  }
  if (freeBookMemoryState.used >= limit) {
    throwFreeBookQuotaExceeded(dayId, limit);
  }
  freeBookMemoryState = { ...freeBookMemoryState, used: freeBookMemoryState.used + 1 };
  return { dayId };
}

/**
 * Best-effort rollback when free-book preparation fails before calling Gemini.
 * Takes the slot consumeFreeBookDailyQuota returned, so it decrements the day
 * the slot was claimed on even if midnight UTC has passed since.
 */
export async function releaseFreeBookDailyQuota(slot: FreeBookQuotaSlot): Promise<void> {
  const { dayId } = slot;
  const d1 = getD1();
  if (d1) {
    await decrementD1FreeBookCounter(d1, dayId).catch((error) => {
      console.error("[freeBookQuota] Failed to release D1 slot", error);
    });
    return;
  }
  const store = getSharedStore();
  if (store) {
    await decrementSharedFreeBookCounter(store, dayId).catch((error) => {
      console.error("[freeBookQuota] Failed to release shared slot", error);
    });
    return;
  }
  if (freeBookMemoryState.dayId === dayId && freeBookMemoryState.used > 0) {
    freeBookMemoryState = { ...freeBookMemoryState, used: freeBookMemoryState.used - 1 };
  }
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
  memoryState = { dayId: -1, used: 0 };
  alertedDayId = -1;
  freeBookMemoryState = { dayId: -1, used: 0 };
  freeBookAlertedDayId = -1;
}
