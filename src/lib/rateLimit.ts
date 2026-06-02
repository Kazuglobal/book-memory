const SHELF_CREATION_LIMIT = 3;
const SHELF_CREATION_WINDOW_MS = 10 * 60 * 1000;
const INTERVIEW_CREATION_LIMIT = 10;
const INTERVIEW_CREATION_WINDOW_MS = 10 * 60 * 1000;
const INTERVIEW_TURN_LIMIT = 30;
const INTERVIEW_TURN_WINDOW_MS = 10 * 60 * 1000;
const CHECKOUT_LIMIT = 10;
const CHECKOUT_WINDOW_MS = 10 * 60 * 1000;
const SHARE_COMMENT_LIMIT = 5;
const SHARE_COMMENT_WINDOW_MS = 10 * 60 * 1000;
const SHARE_LIKE_LIMIT = 60;
const SHARE_LIKE_WINDOW_MS = 10 * 60 * 1000;
const SHARE_ENGAGEMENT_LIMIT = 120;
const SHARE_ENGAGEMENT_WINDOW_MS = 10 * 60 * 1000;

type RateLimitScope =
  | "shelf:create"
  | "interview:create"
  | "interview:turn"
  | "checkout"
  | "share:comment"
  | "share:like"
  | "share:engagement";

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

export function checkCheckoutRateLimit(clientKey: string) {
  return checkRateLimit("checkout", clientKey, {
    limit: CHECKOUT_LIMIT,
    windowMs: CHECKOUT_WINDOW_MS,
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

function getTrustedHeaderClientKey(request: Request): string | null {
  const providerHeader =
    request.headers.get("x-vercel-forwarded-for") ??
    request.headers.get("cf-connecting-ip") ??
    request.headers.get("fly-client-ip") ??
    request.headers.get("true-client-ip") ??
    request.headers.get("x-nf-client-connection-ip");
  const providerClientKey = normalizeClientKey(firstForwardedValue(providerHeader));
  if (providerClientKey) return providerClientKey;

  if (process.env.TRUST_PROXY_HEADERS !== "true") return null;

  return (
    normalizeClientKey(firstForwardedValue(request.headers.get("x-forwarded-for"))) ??
    normalizeClientKey(request.headers.get("x-real-ip"))
  );
}

export function getClientKey(request: Request): string {
  return getTrustedHeaderClientKey(request) ?? "unknown";
}

export function resetShelfCreationRateLimit(): void {
  attemptsByScope.clear();
}
