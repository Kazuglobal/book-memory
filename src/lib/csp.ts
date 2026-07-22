// Audit M-4: nonce-based Content-Security-Policy. Pure, runtime-agnostic helpers
// so the policy can be unit-tested without the edge runtime. The middleware
// (src/middleware.ts) generates a per-request nonce and calls buildCsp().
//
// Rollout is staged via CSP_MODE (see resolveCspMode): "off" (default — no
// change), "report-only" (collect violations against the strict policy without
// enforcing), then "enforce" (drop 'unsafe-inline' for real). This mirrors
// docs/security/csp-nonce-migration-plan.md.

export type CspMode = "off" | "report-only" | "enforce";

/**
 * Resolves CSP_MODE. An explicit "off"/"report-only"/"enforce" value always
 * wins (so production can still be rolled back by setting CSP_MODE=off).
 * When unset/invalid, production-like deployments default to "enforce" (the
 * nonce CSP is battle-tested per docs/security/csp-nonce-migration-plan.md);
 * other environments keep the historical "off" default.
 */
export function resolveCspMode(
  value: string | undefined | null,
  isProductionLike = false
): CspMode {
  const normalized = value?.trim().toLowerCase();
  if (normalized === "off" || normalized === "report-only" || normalized === "enforce") {
    return normalized;
  }
  return isProductionLike ? "enforce" : "off";
}

export interface BuildCspOptions {
  nonce: string;
  // Dev needs 'unsafe-eval' for the Next.js HMR/runtime; never in production.
  isDev: boolean;
  // Optional violation collection endpoint (report-uri).
  reportUri?: string | null;
}

/**
 * Builds the CSP header value. script-src uses a per-request nonce plus
 * 'strict-dynamic' (scripts loaded by a nonced script are trusted), which lets
 * us drop 'unsafe-inline' — the XSS hardening this audit item is about. All
 * other directives mirror the prior static policy in next.config.mjs.
 */
export function buildCsp({ nonce, isDev, reportUri }: BuildCspOptions): string {
  const scriptSrc = [
    "script-src",
    "'self'",
    `'nonce-${nonce}'`,
    "'strict-dynamic'",
    ...(isDev ? ["'unsafe-eval'"] : []),
  ].join(" ");

  const directives = [
    "default-src 'self'",
    "base-uri 'self'",
    "frame-ancestors 'none'",
    "object-src 'none'",
    "form-action 'self' https://checkout.stripe.com",
    // img-src keeps https: because the supabase storage driver serves page
    // images by 302-redirecting <img> to a per-request signed URL on the
    // (env-configured, deploy-specific) storage host. connect-src, however, is
    // locked to 'self': every browser fetch/sendBeacon in the app is same-origin
    // (/api/*), so this closes the exfiltration channel a future XSS would need
    // without breaking anything (S-L4).
    "img-src 'self' data: blob: https:",
    "connect-src 'self'",
    scriptSrc,
    "style-src 'self' 'unsafe-inline'",
    "font-src 'self' data:",
    ...(reportUri ? [`report-uri ${reportUri}`] : []),
  ];

  return directives.join("; ");
}
