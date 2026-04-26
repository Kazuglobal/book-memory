import { PHASE_DEVELOPMENT_SERVER } from "next/constants.js";

const securityHeaders = [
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
    value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'",
  },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), payment=(self)",
  },
];

/**
 * Keep Turbopack dev artifacts isolated from webpack build output.
 * Mixing both in the same `.next` directory can trigger React RSC binding mismatches.
 *
 * @param {string} phase
 * @param {{ defaultConfig?: import('next').NextConfig }} [_context]
 * @returns {import('next').NextConfig}
 */
export default function nextConfig(phase, _context) {
  return {
    distDir: phase === PHASE_DEVELOPMENT_SERVER ? ".next-dev" : ".next",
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
