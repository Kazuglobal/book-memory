import { getCloudflareContext } from "@opennextjs/cloudflare";

/**
 * Bindings only exist while running inside OpenNext on Cloudflare. Standard
 * `next dev`, tests, and build-time evaluation deliberately return null.
 */
export function getCloudflareEnv(): CloudflareEnv | null {
  try {
    const env = getCloudflareContext().env as CloudflareEnv;
    return env?.DEPLOYMENT_PLATFORM === "cloudflare" ? env : null;
  } catch {
    return null;
  }
}

export function requireD1(): D1Database {
  const database = getCloudflareEnv()?.DB;
  if (!database) {
    throw new Error("Cloudflare D1 binding DB is unavailable");
  }
  return database;
}

export function getD1(): D1Database | null {
  return getCloudflareEnv()?.DB ?? null;
}

export function requireBookAssetsBucket(): R2Bucket {
  const bucket = getCloudflareEnv()?.BOOK_ASSETS;
  if (!bucket) {
    throw new Error("Cloudflare R2 binding BOOK_ASSETS is unavailable");
  }
  return bucket;
}
