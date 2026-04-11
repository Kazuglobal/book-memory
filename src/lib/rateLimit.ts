const SHELF_CREATION_LIMIT = 3;
const SHELF_CREATION_WINDOW_MS = 10 * 60 * 1000;

const shelfCreationAttempts = new Map<string, number[]>();

function pruneExpiredAttempts(attempts: number[], now: number): number[] {
  return attempts.filter((timestamp) => now - timestamp < SHELF_CREATION_WINDOW_MS);
}

export function checkShelfCreationRateLimit(clientKey: string): {
  allowed: boolean;
  retryAfterSeconds: number;
} {
  // IP が特定できない場合は誤爆防止のためレートリミットを適用しない
  if (clientKey === "unknown") {
    return { allowed: true, retryAfterSeconds: 0 };
  }

  const now = Date.now();
  const attempts = pruneExpiredAttempts(
    shelfCreationAttempts.get(clientKey) ?? [],
    now
  );

  if (attempts.length >= SHELF_CREATION_LIMIT) {
    const oldest = attempts[0];
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((SHELF_CREATION_WINDOW_MS - (now - oldest)) / 1000)
    );
    shelfCreationAttempts.set(clientKey, attempts);
    return { allowed: false, retryAfterSeconds };
  }

  attempts.push(now);
  shelfCreationAttempts.set(clientKey, attempts);
  return { allowed: true, retryAfterSeconds: 0 };
}

export function getShelfCreationClientKey(request: Request): string {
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
  shelfCreationAttempts.clear();
}
