import { PHASE_DEVELOPMENT_SERVER } from "next/constants.js";
import createNextIntlPlugin from "next-intl/plugin";
import { initOpenNextCloudflareForDev } from "@opennextjs/cloudflare";

initOpenNextCloudflareForDev();

// `createNextIntlPlugin` only accepts a plain NextConfig object — it cannot wrap
// the phase-function form this file exports. Applying it to the *result* instead
// works out the same: getNextConfig() returns Object.assign({}, nextConfig, …),
// so distDir and turbopack.root survive untouched. The request config is picked
// up from next-intl's default location, ./src/i18n/request.ts.
const withNextIntl = createNextIntlPlugin();

/**
 * Build the CSP/security header set. `'unsafe-eval'` is only required by the
 * Next.js dev runtime (HMR / Turbopack), so it is excluded from production
 * builds where it would otherwise weaken XSS defense for a page that renders
 * user- and AI-generated content.
 *
 * @param {boolean} isDev
 */
function buildSecurityHeaders(isDev) {
  // In CSP_MODE=report-only this static policy remains the *enforcing* header
  // (the strict nonce policy is emitted separately as report-only by
  // middleware.ts). 'unsafe-inline' must stay here because report-only mode does
  // NOT inject per-request nonces — dropping it would block Next.js's inline
  // bootstrap scripts and break the page. report-only is therefore a transitional
  // staging mode only; production defaults to "enforce" (nonce, no unsafe-inline).
  const scriptSrc = isDev
    ? "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://challenges.cloudflare.com"
    : "script-src 'self' 'unsafe-inline' https://challenges.cloudflare.com";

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
        "frame-src 'self' https://challenges.cloudflare.com",
        "object-src 'none'",
        "form-action 'self' https://checkout.stripe.com",
        // Private R2 objects are streamed through same-origin, access-checked
        // routes. No cross-origin image host is required in production.
        "img-src 'self' data: blob:",
        "connect-src 'self' https://challenges.cloudflare.com",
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
 * Mirrors src/lib/csp.ts#resolveCspMode. Can't import that module directly
 * (next.config.mjs is loaded by plain Node, not the TS/SWC pipeline), so the
 * same default is duplicated here: an explicit CSP_MODE always wins, and
 * unset/invalid defaults to "enforce" in production-like environments so the
 * nonce CSP is on by default without relying on a dashboard env var.
 *
 * @returns {"off" | "report-only" | "enforce"}
 */
function resolveCspMode() {
  const isProductionLike =
    process.env.NODE_ENV === "production" || process.env.VERCEL_ENV === "production";
  const normalized = (process.env.CSP_MODE || "").trim().toLowerCase();
  if (normalized === "off" || normalized === "report-only" || normalized === "enforce") {
    return normalized;
  }
  return isProductionLike ? "enforce" : "off";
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
  const cspMode = resolveCspMode();
  const securityHeaders = buildSecurityHeaders(isDev).filter(
    (header) =>
      cspMode !== "enforce" || header.key !== "Content-Security-Policy"
  );

  return withNextIntl({
    // Prisma's Cloudflare/Workerd export must remain external so OpenNext can
    // resolve the adapter-aware client instead of bundling the host-native
    // query engine into the Worker.
    serverExternalPackages: ["@prisma/client", ".prisma/client"],
    ...(isDev ? { distDir: ".next-dev" } : {}),
    // `next dev` runs server code in Node, where `@prisma/client/wasm.js` cannot
    // load its engine (`import('./query_engine_bg.wasm')` resolves to undefined
    // and every query throws PrismaClientInitializationError). Serve the Node
    // entry there instead; it accepts the same D1 adapter via the local binding
    // from initOpenNextCloudflareForDev. Production (workerd) keeps the WASM build.
    ...(isDev
      ? {
          webpack(config, { isServer }) {
            if (isServer) {
              config.externals = [
                ({ request }, callback) =>
                  request === "@prisma/client/wasm.js"
                    ? callback(null, "commonjs @prisma/client")
                    : callback(),
                ...[config.externals ?? []].flat(),
              ];
            }
            return config;
          },
        }
      : {}),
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
  });
}
