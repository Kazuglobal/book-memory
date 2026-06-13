import { PHASE_DEVELOPMENT_SERVER } from "next/constants.js";

/**
 * Build the CSP/security header set. `'unsafe-eval'` is only required by the
 * Next.js dev runtime (HMR / Turbopack), so it is excluded from production
 * builds where it would otherwise weaken XSS defense for a page that renders
 * user- and AI-generated content.
 *
 * @param {boolean} isDev
 */
function buildSecurityHeaders(isDev) {
  const scriptSrc = isDev
    ? "script-src 'self' 'unsafe-inline' 'unsafe-eval'"
    : "script-src 'self' 'unsafe-inline'";

  return [
    {
      key: "X-Content-Type-Options",
      value: "nosniff",
    },
    {
      key: "Referrer-Policy",
      value: "strict-origin-when-cross-origin",
    },
    {
      key: "X-Frame-Options",
      value: "DENY",
    },
    {
      key: "Content-Security-Policy",
      value: [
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
      ].join("; "),
    },
    {
      key: "Strict-Transport-Security",
      value: "max-age=63072000; includeSubDomains; preload",
    },
    {
      key: "Permissions-Policy",
      value: "camera=(), microphone=(), geolocation=(), payment=(self)",
    },
  ];
}

/**
 * Keep Turbopack dev artifacts isolated from webpack build output.
 * Mixing both in the same `.next` directory can trigger React RSC binding mismatches.
 *
 * @param {string} phase
 * @param {{ defaultConfig?: import('next').NextConfig }} [_context]
 * @returns {import('next').NextConfig}
 */
export default function nextConfig(phase, _context) {
  const isDev = phase === PHASE_DEVELOPMENT_SERVER;
  // Audit M-4: in CSP_MODE=enforce the nonce CSP is emitted per-request by
  // middleware.ts; drop the static Content-Security-Policy here so the browser
  // never sees two conflicting policies. "off" / "report-only" keep this
  // enforcing policy (report-only adds a separate report-only header).
  const cspMode = (process.env.CSP_MODE || "off").trim().toLowerCase();
  const securityHeaders = buildSecurityHeaders(isDev).filter(
    (header) =>
      cspMode !== "enforce" || header.key !== "Content-Security-Policy"
  );

  return {
    ...(isDev ? { distDir: ".next-dev" } : {}),
    turbopack: {
      root: process.cwd(),
    },
    async headers() {
      return [
        {
          source: "/:path*",
          headers: securityHeaders,
        },
      ];
    },
  };
}
