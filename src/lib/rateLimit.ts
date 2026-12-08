import { getCloudflareEnv } from "./cloudflare";

const SHELF_CREATION_LIMIT = 3;
const SHELF_CREATION_WINDOW_MS = 10 * 60 * 1000;
const INTERVIEW_CREATION_LIMIT = 10;
const INTERVIEW_CREATION_WINDOW_MS = 10 * 60 * 1000;
const INTERVIEW_TURN_LIMIT = 30;
const INTERVIEW_TURN_WINDOW_MS = 10 * 60 * 1000;
const CHECKOUT_LIMIT = 10;
const CHECKOUT_WINDOW_MS = 10 * 60 * 1000;
// Verify is polled by the success page every ~2s while the book is generating
// (up to the 10-minute maxDuration=600s), so it needs a far more generous
// bucket than checkout creation. The cap still bounds how often an attacker
// holding a session_id can force Stripe `sessions.retrieve` calls.
const CHECKOUT_VERIFY_LIMIT = 600;
const CHECKOUT_VERIFY_WINDOW_MS = 10 * 60 * 1000;
const SHARE_COMMENT_LIMIT = 5;
const SHARE_COMMENT_WINDOW_MS = 10 * 60 * 1000;
const SHARE_LIKE_LIMIT = 60;
const SHARE_LIKE_WINDOW_MS = 10 * 60 * 1000;
const SHARE_ENGAGEMENT_LIMIT = 120;
const SHARE_ENGAGEMENT_WINDOW_MS = 10 * 60 * 1000;
// Public share views are unauthenticated; the UUID is unguessable so the limit
// only needs to bound bulk scraping, not normal reading (audit L-3).
const SHARE_VIEW_LIMIT = 300;
const SHARE_VIEW_WINDOW_MS = 10 * 60 * 1000;
// Recovery emails are expensive and enumeration-sensitive (audit H-1).
const BOOK_RECOVER_LIMIT = 5;
const BOOK_RECOVER_WINDOW_MS = 10 * 60 * 1000;
// 施策3: 表紙プレビューは Gemini テキスト+画像を1回ずつ消費する。
// インタビュー1件につき1回のDBガードに加え、IP単位でも生成試行を絞る。
const INTERVIEW_PREVIEW_LIMIT = 5;
const INTERVIEW_PREVIEW_WINDOW_MS = 10 * 60 * 1000;
// 無料2ページミニ絵本: 同一IPからの連打・API浪費を防ぐため24時間あたり2回に制限。
const FREE_BOOK_LIMIT = 2;
const FREE_BOOK_WINDOW_MS = 24 * 60 * 60 * 1000;

type RateLimitScope =
  | "shelf:create"
  | "interview:create"
  | "interview:turn"
  | "interview:preview"
  | "free:book"
  | "free:verify:client"
  | "free:verify:total"
  | "checkout"
  | "checkout:verify"
  | "share:comment"
  | "share:like"
  | "share:engagement"
  | "share:view"
  | "book:recover"
  | "book:recover:recipient"
  | "book:recover:send"
  | "book:publication";

const attemptsByScope = new Map<RateLimitScope, Map<string, number[]>>();

type RateLimitResult = {
  allowed: boolean;
  retryAfterSeconds: number;
};

type RateLimitOptions = { limit: number; windowMs: number };

type SharedRateLimitStore = {
  url: string;
  token: string;
};

function getScopeAttempts(scope: RateLimitScope): Map<string, number[]> {
  let scopeAttempts = attemptsByScope.get(scope);
  if (!scopeAttempts) {
    scopeAttempts = new Map<string, number[]>();
    attemptsByScope.set(scope, scopeAttempts);
  }
  return scopeAttempts;
}

function getSharedRateLimitStore(): SharedRateLimitStore | null {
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

function isProductionLike(): boolean {
  return process.env.NODE_ENV === "production" || process.env.VERCEL_ENV === "production";
}

function requiresSharedStore(): boolean {
  return isProductionLike();
}

function getFixedWindowRetryAfterSeconds(now: number, windowMs: number): number {
  const nextWindowStartsAt = (Math.floor(now / windowMs) + 1) * windowMs;
  return Math.max(1, Math.ceil((nextWindowStartsAt - now) / 1000));
}

async function sendRedisPipeline(
  store: SharedRateLimitStore,
  commands: Array<Array<string | number>>
): Promise<Array<{ result?: unknown; error?: string }>> {
  const response = await fetch(`${store.url}/pipeline`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${store.token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(commands),
  });

  if (!response.ok) {
    throw new Error(`Rate limit store returned ${response.status}`);
  }

  const results = (await response.json()) as Array<{ result?: unknown; error?: string }>;
  const failed = results.find((result) => result.error);
  if (failed) {
    throw new Error(`Rate limit store command failed: ${failed.error}`);
  }

  return results;
}

async function checkSharedRateLimit(
  store: SharedRateLimitStore,
  scope: RateLimitScope,
  clientKey: string,
  options: RateLimitOptions
): Promise<RateLimitResult> {
  const now = Date.now();
  const windowId = Math.floor(now / options.windowMs);
  const retryAfterSeconds = getFixedWindowRetryAfterSeconds(now, options.windowMs);
  const redisKey = `rate-limit:${scope}:${clientKey}:${windowId}`;
  const ttlSeconds = Math.ceil(options.windowMs / 1000) + 5;

  const results = await sendRedisPipeline(store, [
    ["INCR", redisKey],
    ["EXPIRE", redisKey, ttlSeconds],
  ]);
  const attempts = Number(results[0]?.result);

  if (!Number.isFinite(attempts)) {
    throw new Error("Rate limit store returned a non-numeric counter");
  }

  return {
    allowed: attempts <= options.limit,
    retryAfterSeconds: attempts <= options.limit ? 0 : retryAfterSeconds,
  };
}

async function checkD1RateLimit(
  database: D1Database,
  scope: RateLimitScope,
  clientKey: string,
  options: RateLimitOptions
): Promise<RateLimitResult> {
  const now = Date.now();
  const windowId = Math.floor(now / options.windowMs);
  const updatedAt = new Date(now).toISOString();
  const expiresAt = new Date((windowId + 1) * options.windowMs).toISOString();
  const key = `rate-limit:${scope}:${clientKey}:${windowId}`;

  const row = await database
    .prepare(
      'INSERT INTO "RateLimitBucket" ("key", "attempts", "expiresAt", "updatedAt") ' +
        "VALUES (?, 1, ?, ?) " +
        'ON CONFLICT("key") DO UPDATE SET "attempts" = "attempts" + 1, ' +
        '"updatedAt" = excluded."updatedAt" WHERE "attempts" < ? RETURNING "attempts"'
    )
    .bind(key, expiresAt, updatedAt, options.limit)
    .first<{ attempts: number }>();

  // SQLite returns no row when the guarded update leaves a saturated bucket alone.
  if (row === null) {
    return { allowed: false, retryAfterSeconds: getFixedWindowRetryAfterSeconds(now, options.windowMs) };
  }
  if (!Number.isFinite(row.attempts)) {
    throw new Error("D1 rate limit store returned a non-numeric counter");
  }

  return { allowed: true, retryAfterSeconds: 0 };
}

function checkMemoryRateLimit(
  scope: RateLimitScope,
  clientKey: string,
  options: RateLimitOptions
): RateLimitResult {
  const now = Date.now();
  const scopeAttempts = getScopeAttempts(scope);
  const attempts = (scopeAttempts.get(clientKey) ?? []).filter(
    (timestamp) => now - timestamp < options.windowMs
  );

  if (attempts.length >= options.limit) {
    const oldest = attempts[0];
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((options.windowMs - (now - oldest)) / 1000)
    );
    scopeAttempts.set(clientKey, attempts);
    return { allowed: false, retryAfterSeconds };
  }

  attempts.push(now);
  scopeAttempts.set(clientKey, attempts);
  return { allowed: true, retryAfterSeconds: 0 };
}

export async function checkRateLimit(
  scope: RateLimitScope,
  clientKey: string,
  options: RateLimitOptions
): Promise<RateLimitResult> {
  const d1 = getCloudflareEnv()?.DB;
  if (d1) {
    try {
      return await checkD1RateLimit(d1, scope, clientKey, options);
    } catch (error) {
      console.error("[rateLimit.d1]", error);
      return { allowed: false, retryAfterSeconds: 60 };
    }
  }

  const sharedStore = getSharedRateLimitStore();

  if (sharedStore) {
    try {
      return await checkSharedRateLimit(sharedStore, scope, clientKey, options);
    } catch (error) {
      if (requiresSharedStore()) {
        console.error("[rateLimit.shared]", error);
        return { allowed: false, retryAfterSeconds: 60 };
      }
    }
  }

  if (requiresSharedStore()) {
    console.error(
      `[rateLimit] ${scope} requires KV_REST_API_URL/KV_REST_API_TOKEN, UPSTASH_REDIS_REST_URL/UPSTASH_REDIS_REST_TOKEN, or RATELIMIT_REDIS_REST_URL/RATELIMIT_REDIS_REST_TOKEN in production`
    );
    return { allowed: false, retryAfterSeconds: 60 };
  }

  return checkMemoryRateLimit(scope, clientKey, options);
}

export function checkShelfCreationRateLimit(clientKey: string) {
  return checkRateLimit("shelf:create", clientKey, {
    limit: SHELF_CREATION_LIMIT,
    windowMs: SHELF_CREATION_WINDOW_MS,
  });
}

export function checkInterviewCreationRateLimit(clientKey: string) {
  return checkRateLimit("interview:create", clientKey, {
    limit: INTERVIEW_CREATION_LIMIT,
    windowMs: INTERVIEW_CREATION_WINDOW_MS,
  });
}

export function checkInterviewTurnRateLimit(clientKey: string) {
  return checkRateLimit("interview:turn", clientKey, {
    limit: INTERVIEW_TURN_LIMIT,
    windowMs: INTERVIEW_TURN_WINDOW_MS,
  });
}

export function checkInterviewPreviewRateLimit(clientKey: string) {
  return checkRateLimit("interview:preview", clientKey, {
    limit: INTERVIEW_PREVIEW_LIMIT,
    windowMs: INTERVIEW_PREVIEW_WINDOW_MS,
  });
}

export function checkFreeBookRateLimit(clientKey: string) {
  return checkRateLimit("free:book", clientKey, {
    limit: FREE_BOOK_LIMIT,
    windowMs: FREE_BOOK_WINDOW_MS,
  });
}

export async function checkFreeBookVerificationRateLimit(clientKey: string) {
  // A failed challenge does not consume the existing two-book allowance.
  const client = await checkRateLimit("free:verify:client", clientKey, { limit: 60, windowMs: 600_000 });
  if (!client.allowed) return client;
  return checkRateLimit("free:verify:total", "all", { limit: 120, windowMs: 60_000 });
}

export function checkCheckoutRateLimit(clientKey: string) {
  return checkRateLimit("checkout", clientKey, {
    limit: CHECKOUT_LIMIT,
    windowMs: CHECKOUT_WINDOW_MS,
  });
}

export function checkCheckoutVerifyRateLimit(clientKey: string) {
  return checkRateLimit("checkout:verify", clientKey, {
    limit: CHECKOUT_VERIFY_LIMIT,
    windowMs: CHECKOUT_VERIFY_WINDOW_MS,
  });
}

export function checkShareCommentRateLimit(clientKey: string) {
  return checkRateLimit("share:comment", clientKey, {
    limit: SHARE_COMMENT_LIMIT,
    windowMs: SHARE_COMMENT_WINDOW_MS,
  });
}

export function checkShareLikeRateLimit(clientKey: string) {
  return checkRateLimit("share:like", clientKey, {
    limit: SHARE_LIKE_LIMIT,
    windowMs: SHARE_LIKE_WINDOW_MS,
  });
}

export function checkShareEngagementRateLimit(clientKey: string) {
  return checkRateLimit("share:engagement", clientKey, {
    limit: SHARE_ENGAGEMENT_LIMIT,
    windowMs: SHARE_ENGAGEMENT_WINDOW_MS,
  });
}

export function checkBookRecoveryRateLimit(clientKey: string) {
  return checkRateLimit("book:recover", clientKey, {
    limit: BOOK_RECOVER_LIMIT,
    windowMs: BOOK_RECOVER_WINDOW_MS,
  });
}

export async function checkRecoveryEmailSendRateLimit(recipientKey: string): Promise<boolean> {
  const recipient = await checkRateLimit("book:recover:recipient", recipientKey, { limit: 2, windowMs: 600_000 });
  if (!recipient.allowed) return false;
  const total = await checkRateLimit("book:recover:send", "all", { limit: 30, windowMs: 60_000 });
  return total.allowed;
}

// Only authenticated owners reach the content-review boundary. Bound review
// spend per book as well as the existing shared provider-attempt daily quota.
export function checkBookPublicationRateLimit(bookId: string) {
  return checkRateLimit("book:publication", bookId, { limit: 10, windowMs: 5 * 60 * 1000 });
}

export function checkShareViewRateLimit(clientKey: string) {
  return checkRateLimit("share:view", clientKey, {
    limit: SHARE_VIEW_LIMIT,
    windowMs: SHARE_VIEW_WINDOW_MS,
  });
}

export function getShelfCreationClientKey(request: Request): string {
  return getClientKey(request);
}

function normalizeClientKey(value: string | null): string | null {
  const trimmed = value?.trim();
  if (!trimmed) return null;
  return encodeURIComponent(trimmed).slice(0, 160);
}

function firstForwardedValue(value: string | null): string | null {
  return value?.split(",")[0]?.trim() ?? null;
}

// Provider-specific client-IP headers. Each of these is only trustworthy on the
// platform that sets it — that platform's edge overwrites the header, so a client
// cannot forge it. On any OTHER platform the same header is fully attacker
// controlled, so trusting all of them unconditionally lets an attacker rotate the
// rate-limit bucket key at will. We therefore trust exactly ONE header: the one
// belonging to the platform we are actually deployed on.
const PROXY_HEADER_BY_PLATFORM: Record<string, string> = {
  vercel: "x-vercel-forwarded-for",
  cloudflare: "cf-connecting-ip",
  fly: "fly-client-ip",
  akamai: "true-client-ip",
  netlify: "x-nf-client-connection-ip",
};

function getTrustedProxyHeaderName(): string | null {
  const configured = process.env.RATELIMIT_TRUSTED_PROXY?.trim().toLowerCase();
  if (configured && PROXY_HEADER_BY_PLATFORM[configured]) {
    return PROXY_HEADER_BY_PLATFORM[configured];
  }

  // Vercel sets `VERCEL=1` in every deployment, and its edge always overwrites
  // `x-vercel-forwarded-for`, so auto-detecting it is safe and needs no config.
  if (process.env.VERCEL === "1") {
    return PROXY_HEADER_BY_PLATFORM.vercel;
  }

  return null;
}

function getTrustedHeaderClientKey(request: Request): string | null {
  const trustedHeaderName = getTrustedProxyHeaderName();
  if (trustedHeaderName) {
    const providerClientKey = normalizeClientKey(
      firstForwardedValue(request.headers.get(trustedHeaderName))
    );
    if (providerClientKey) return providerClientKey;
  }

  if (process.env.TRUST_PROXY_HEADERS !== "true") return null;

  return (
    normalizeClientKey(firstForwardedValue(request.headers.get("x-forwarded-for"))) ??
    normalizeClientKey(request.headers.get("x-real-ip"))
  );
}

// Audit M-3: when no trusted proxy header resolves, every client shares the
// "unknown" bucket — one attacker can lock out all users on low-limit scopes.
// assertProductionRuntimeConfig() fails closed at startup when no trusted
// source is configured; this export lets it check, and the runtime alert below
// catches the residual case (trusted header configured but missing at runtime).
export function hasTrustedClientKeySource(): boolean {
  return (
    getTrustedProxyHeaderName() !== null ||
    process.env.TRUST_PROXY_HEADERS === "true"
  );
}

let alertedUnknownClientKey = false;

export function getClientKey(request: Request): string {
  const trustedKey = getTrustedHeaderClientKey(request);
  if (trustedKey) return trustedKey;

  if (isProductionLike() && !alertedUnknownClientKey) {
    alertedUnknownClientKey = true;
    console.error(
      "[ALERT][rate_limit_unknown_client] Client identity could not be resolved from " +
        "trusted proxy headers; all clients now share one rate-limit bucket. Check " +
        "RATELIMIT_TRUSTED_PROXY / VERCEL / TRUST_PROXY_HEADERS configuration."
    );
  }

  return "unknown";
}

export function resetRateLimitStateForTests(): void {
  attemptsByScope.clear();
}
