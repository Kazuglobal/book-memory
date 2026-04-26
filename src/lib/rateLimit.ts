const SHELF_CREATION_LIMIT = 3;
const SHELF_CREATION_WINDOW_MS = 10 * 60 * 1000;
const INTERVIEW_CREATION_LIMIT = 10;
const INTERVIEW_CREATION_WINDOW_MS = 10 * 60 * 1000;
const INTERVIEW_TURN_LIMIT = 30;
const INTERVIEW_TURN_WINDOW_MS = 10 * 60 * 1000;
const CHECKOUT_LIMIT = 10;
const CHECKOUT_WINDOW_MS = 10 * 60 * 1000;

type RateLimitScope = "shelf:create" | "interview:create" | "interview:turn" | "checkout";

const attemptsByScope = new Map<RateLimitScope, Map<string, number[]>>();

function getScopeAttempts(scope: RateLimitScope): Map<string, number[]> {
  let scopeAttempts = attemptsByScope.get(scope);
  if (!scopeAttempts) {
    scopeAttempts = new Map<string, number[]>();
    attemptsByScope.set(scope, scopeAttempts);
  }
  return scopeAttempts;
}

export function checkRateLimit(
  scope: RateLimitScope,
  clientKey: string,
  options: { limit: number; windowMs: number }
): {
  allowed: boolean;
  retryAfterSeconds: number;
} {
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

export function getShelfCreationClientKey(request: Request): string {
  return getClientKey(request);
}

export function getClientKey(request: Request): string {
  const forwardedFor = request.headers.get("x-forwarded-for");
  if (forwardedFor) {
    return forwardedFor.split(",")[0].trim();
  }

  const realIp = request.headers.get("x-real-ip");
  if (realIp) {
    return realIp.trim();
  }

  return "unknown";
}

export function resetShelfCreationRateLimit(): void {
  attemptsByScope.clear();
}
