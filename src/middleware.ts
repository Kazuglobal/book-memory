import { NextResponse, type NextRequest } from "next/server";
import { buildCsp, resolveCspMode } from "@/lib/csp";

// Audit M-4: per-request nonce CSP. Staged via CSP_MODE:
//   off (default)  -> pass-through; the static CSP in next.config.mjs stands.
//   report-only    -> emit Content-Security-Policy-Report-Only with the nonce
//                     policy (collect violations; nothing is blocked). The
//                     enforcing static CSP in next.config.mjs is unchanged.
//   enforce        -> emit Content-Security-Policy with the nonce policy.
//                     next.config.mjs drops its static CSP in this mode so the
//                     browser sees exactly one policy.
//
// Next.js reads the nonce from the request's Content-Security-Policy header and
// applies it to its own bootstrap <script> tags, so no app code changes are
// needed (the app has zero inline scripts / dangerouslySetInnerHTML).

function generateNonce(): string {
  // Edge-runtime safe (no Node Buffer): base64 of a random UUID.
  return btoa(crypto.randomUUID());
}

function isProductionLike(): boolean {
  return process.env.NODE_ENV === "production" || process.env.VERCEL_ENV === "production";
}

export function middleware(request: NextRequest) {
  const mode = resolveCspMode(process.env.CSP_MODE, isProductionLike());
  if (mode === "off") {
    return NextResponse.next();
  }

  const nonce = generateNonce();
  const csp = buildCsp({
    nonce,
    isDev: process.env.NODE_ENV === "development",
    reportUri: process.env.CSP_REPORT_URI,
  });

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  // Next.js extracts the nonce from this request header to nonce its scripts.
  requestHeaders.set("Content-Security-Policy", csp);

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set(
    mode === "enforce"
      ? "Content-Security-Policy"
      : "Content-Security-Policy-Report-Only",
    csp
  );
  return response;
}

export const config = {
  // Run on document/API requests; skip static assets and images for performance.
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:png|jpg|jpeg|gif|svg|webp|ico|woff2?|ttf|map)$).*)",
  ],
};
