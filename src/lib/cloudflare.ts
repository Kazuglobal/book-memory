import { getCloudflareContext } from "@opennextjs/cloudflare";

type CloudflareContextWithEnv = { env?: CloudflareEnv };

// OpenNext exposes the request context through a global symbol. Reading that
// symbol first keeps this binding lookup resilient when application code and
// the generated Worker bundle contain separate copies of the OpenNext module.
const CLOUDFLARE_CONTEXT_SYMBOL = Symbol.for("__cloudflare-context__");

function getRequestCloudflareEnv(): CloudflareEnv | null {
  const globalContext = (
    globalThis as typeof globalThis & {
      [CLOUDFLARE_CONTEXT_SYMBOL]?: CloudflareContextWithEnv;
    }
  )[CLOUDFLARE_CONTEXT_SYMBOL];

  if (globalContext?.env) return globalContext.env;

  try {
    return getCloudflareContext().env as CloudflareEnv;
  } catch {
    return null;
  }
}

/**
 * Bindings only exist while running inside OpenNext on Cloudflare. Standard
 * `next dev`, tests, and build-time evaluation deliberately return null.
 */
export function getCloudflareEnv(): CloudflareEnv | null {
  const env = getRequestCloudflareEnv();
  if (!env) return null;

  // The generated Worker validates DEPLOYMENT_PLATFORM before dispatch. Keep
  // this check request-scoped; process.env is shared across requests and must
  // not be used to authorize a different binding context.
  return env.DEPLOYMENT_PLATFORM === "cloudflare" ? env : null;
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

export function getEmailBinding(): SendEmail | null {
  const binding = getCloudflareEnv()?.EMAIL;
  return binding && typeof binding.send === "function" ? binding : null;
}
