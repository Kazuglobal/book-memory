import { PHASE_DEVELOPMENT_SERVER } from "next/constants.js";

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
  };
}
