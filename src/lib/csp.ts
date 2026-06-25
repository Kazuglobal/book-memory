// Audit M-4: nonce-based Content-Security-Policy. Pure, runtime-agnostic helpers
// so the policy can be unit-tested without the edge runtime. The middleware
// (src/middleware.ts) generates a per-request nonce and calls buildCsp().
//
// Rollout is staged via CSP_MODE (see resolveCspMode): "off" (default — no
// change), "report-only" (collect violations against the strict policy without
// enforcing), then "enforce" (drop 'unsafe-inline' for real). This mirrors
// docs/security/csp-nonce-migration-plan.md.

export type CspMode = "off" | "report-only" | "enforce";

export function resolveCspMode(value: string | undefined | null): CspMode {
  const normalized = value?.trim().toLowerCase();
  if (normalized === "report-only" || normalized === "enforce") {
    return normalized;
  }
  return "off";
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
    "img-src 'self' data: blob: https:",
    "connect-src 'self' https:",
    scriptSrc,
    "style-src 'self' 'unsafe-inline'",
    "font-src 'self' data:",
    ...(reportUri ? [`report-uri ${reportUri}`] : []),
  ];

  return directives.join("; ");
}
