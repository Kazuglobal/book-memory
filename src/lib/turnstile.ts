const TURNSTILE_SITEVERIFY_URL =
  "https://challenges.cloudflare.com/turnstile/v0/siteverify";
const TURNSTILE_TIMEOUT_MS = 10_000;
const MAX_TURNSTILE_TOKEN_LENGTH = 2048;

export const TURNSTILE_FREE_BOOK_ACTION = "free_book" as const;

// Official Cloudflare Turnstile "Always Passes" testing credentials.
// Strictly restricted to non-hosted local development; never accepted in
// staging or production deployments.
export const TURNSTILE_TEST_SITEKEY = "1x00000000000000000000AA";
export const TURNSTILE_TEST_SECRET = "1x0000000000000000000000000000000AA";

const LOOPBACK_HOSTNAMES = new Set(["localhost", "127.0.0.1", "::1"]);

export type TurnstileVerifyResult =
  | { ok: true }
  | {
      ok: false;
      reason:
        | "invalid_token"
        | "misconfigured"
        | "network_error"
        | "rejected";
    };

export function isTurnstileTestingKey(value: string): boolean {
  const trimmed = value.trim();
  return /^[123]x0{10,}[A-Za-z0-9_-]*$/.test(trimmed);
}

function isHostedDeployment(): boolean {
  return (
    process.env.DEPLOYMENT_PLATFORM === "cloudflare" ||
    process.env.DEPLOYMENT_TIER === "staging" ||
    process.env.DEPLOYMENT_TIER === "production" ||
    process.env.NODE_ENV === "production" ||
    process.env.VERCEL_ENV === "production"
  );
}

function isProductionTier(): boolean {
  if (process.env.DEPLOYMENT_TIER === "staging") {
    return false;
  }
  return (
    process.env.DEPLOYMENT_TIER === "production" ||
    process.env.NODE_ENV === "production" ||
    process.env.VERCEL_ENV === "production"
  );
}

/**
 * Returns the Turnstile site key for client widget rendering, or null when
 * Turnstile is not configured for a hosted deployment.
 *
 * Local development falls back to Cloudflare's official "Always Passes" test
 * sitekey so developers can exercise the flow without live credentials.
 */
export function getTurnstileSiteKey(): string | null {
  // Not NEXT_PUBLIC_*: Next inlines those at build time, server code included,
  // so the build machine's value would override the Worker's secret. The page
  // reads the key here and hands it to the widget as a prop.
  const configured = process.env.TURNSTILE_SITE_KEY?.trim() ?? "";
  if (configured) {
    if (isProductionTier() && isTurnstileTestingKey(configured)) {
      return null;
    }
    return configured;
  }

  if (!isHostedDeployment()) {
    return TURNSTILE_TEST_SITEKEY;
  }

  return null;
}

export function parseTurnstileHostnames(raw: string | undefined): Set<string> {
  return new Set(
    (raw ?? "")
      .split(",")
      .map((hostname) => hostname.trim().toLowerCase())
      .filter(Boolean)
  );
}

export function hasLoopbackTurnstileHostname(hostnames: Set<string>): boolean {
  for (const hostname of hostnames) {
    if (LOOPBACK_HOSTNAMES.has(hostname)) {
      return true;
    }
  }
  return false;
}

function resolveTurnstileServerConfig(): {
  secret: string;
  expectedHostnames: Set<string>;
  usingLocalTestFallback: boolean;
} | null {
  const hosted = isHostedDeployment();
  const production = isProductionTier();
  const configuredSecret = process.env.TURNSTILE_SECRET?.trim() ?? "";
  const configuredHostnames = parseTurnstileHostnames(
    process.env.TURNSTILE_HOSTNAMES
  );

  if (configuredSecret) {
    if (production && isTurnstileTestingKey(configuredSecret)) {
      return null;
    }
    if (configuredHostnames.size === 0) {
      if (!hosted && isTurnstileTestingKey(configuredSecret)) {
        return {
          secret: configuredSecret,
          expectedHostnames: new Set(["localhost", "127.0.0.1"]),
          usingLocalTestFallback: true,
        };
      }
      return null;
    }
    if (production && hasLoopbackTurnstileHostname(configuredHostnames)) {
      return null;
    }
    return {
      secret: configuredSecret,
      expectedHostnames: configuredHostnames,
      usingLocalTestFallback: !hosted && isTurnstileTestingKey(configuredSecret),
    };
  }

  if (hosted) {
    return null;
  }

  return {
    secret: TURNSTILE_TEST_SECRET,
    expectedHostnames:
      configuredHostnames.size > 0
        ? configuredHostnames
        : new Set(["localhost", "127.0.0.1"]),
    usingLocalTestFallback: true,
  };
}

export function isTurnstileConfigured(): boolean {
  return resolveTurnstileServerConfig() !== null && getTurnstileSiteKey() !== null;
}

export function isTurnstileTokenCandidate(token: unknown): token is string {
  return typeof token === "string" && token.length > 0 && token.length <= MAX_TURNSTILE_TOKEN_LENGTH;
}

/**
 * Canonical server-side Cloudflare Turnstile Siteverify check.
 *
 * Fails closed on missing config, invalid token shape, network errors, non-2xx
 * responses, invalid JSON, action mismatch, or hostname mismatch.
 */
export async function verifyTurnstileToken(params: {
  token: unknown;
  expectedAction: string;
  remoteIp?: string | null;
}): Promise<TurnstileVerifyResult> {
  const { token, expectedAction, remoteIp } = params;

  if (!isTurnstileTokenCandidate(token)) {
    return { ok: false, reason: "invalid_token" };
  }

  const config = resolveTurnstileServerConfig();
  if (!config || config.expectedHostnames.size === 0) {
    console.error(
      "[ALERT][turnstile_misconfigured] TURNSTILE_SECRET or TURNSTILE_HOSTNAMES is missing/invalid; failing closed."
    );
    return { ok: false, reason: "misconfigured" };
  }

  const body = new URLSearchParams({
    secret: config.secret,
    response: token,
  });
  const normalizedIp = remoteIp?.trim();
  if (normalizedIp && normalizedIp !== "unknown") {
    body.set("remoteip", normalizedIp);
  }

  let result: {
    success?: unknown;
    action?: unknown;
    hostname?: unknown;
    "error-codes"?: unknown;
  };
  try {
    const response = await fetch(TURNSTILE_SITEVERIFY_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      signal: AbortSignal.timeout(TURNSTILE_TIMEOUT_MS),
      body,
    });
    if (!response.ok) {
      throw new Error(`siteverify ${response.status}`);
    }
    result = (await response.json()) as typeof result;
  } catch (error) {
    console.error("[turnstile] Siteverify request failed; failing closed", error);
    return { ok: false, reason: "network_error" };
  }

  if (result?.success !== true) {
    return { ok: false, reason: "rejected" };
  }

  // Official Cloudflare dummy test secret returns a synthetic payload
  // ({ success: true, hostname: "example.com", action: "" }). Only allow that
  // shortcut in non-hosted local development.
  if (config.usingLocalTestFallback) {
    return { ok: true };
  }

  const returnedAction = typeof result.action === "string" ? result.action : "";
  const returnedHostname =
    typeof result.hostname === "string" ? result.hostname.toLowerCase() : "";

  if (
    returnedAction !== expectedAction ||
    !config.expectedHostnames.has(returnedHostname)
  ) {
    return { ok: false, reason: "rejected" };
  }

  return { ok: true };
}
