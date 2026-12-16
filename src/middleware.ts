import { NextResponse, type NextRequest } from "next/server";
import { buildCsp, resolveCspMode } from "@/lib/csp";
import { isPrivateAssetPath } from "@/lib/privateAssetPaths";
import {
  LOCALE_COOKIE_MAX_AGE,
  LOCALE_COOKIE_NAME,
  LOCALE_HEADER_NAME,
  localeFromCookieHeader,
  localeFromPathname,
  resolveLocale,
} from "@/lib/localeResolution";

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
  if (isPrivateAssetPath(request.url)) {
    return new NextResponse("Not found", {
      status: 404,
      headers: { "Cache-Control": "no-store" },
    });
  }
  const cookieHeader = request.headers.get("cookie");
  const { pathname } = request.nextUrl;

  // 管理画面は単独のHTML応答で、独自のCSP・キャッシュ禁止・認証を適用する。
  // 公開画面用のCSPやロケールCookieをこのルートには付けない。
  if (pathname === "/admin/usage") return NextResponse.next();

  // Locale resolution lives here because this is the only place that can see the
  // pathname: server components can't read it, so the `/en...` URL rule would be
  // unenforceable further down. The result is forwarded on `x-locale`, which
  // src/i18n/request.ts and src/lib/requestLocale.ts both read.
  const cookieLocale = localeFromCookieHeader(cookieHeader);
  const locale = resolveLocale({
    pathname,
    cookieHeader,
    acceptLanguage: request.headers.get("accept-language"),
  });
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set(LOCALE_HEADER_NAME, locale);

  const mode = resolveCspMode(process.env.CSP_MODE, isProductionLike());
  let csp: string | null = null;
  if (mode !== "off") {
    const nonce = generateNonce();
    csp = buildCsp({
      nonce,
      isDev: process.env.NODE_ENV === "development",
      reportUri: process.env.CSP_REPORT_URI,
    });
    requestHeaders.set("x-nonce", nonce);
    // Next.js extracts the nonce from this request header to nonce its scripts.
    requestHeaders.set("Content-Security-Policy", csp);
  }

  const response = NextResponse.next({ request: { headers: requestHeaders } });

  if (csp) {
    response.headers.set(
      mode === "enforce"
        ? "Content-Security-Policy"
        : "Content-Security-Policy-Report-Only",
      csp
    );
  }

  // Someone arriving on /en from search or a shared link carries the locale in
  // the URL only. The funnel (/shelf/new, /interview/…) has no /en routes, so
  // seed the cookie here — otherwise the English landing page's CTA would drop
  // them straight into Japanese screens.
  //
  // Only when no cookie exists yet: re-stamping on every /en request would
  // silently undo a language the visitor picked in the switcher, so someone who
  // chose Japanese while reading /en would be flipped back to English on reload.
  // Changing an existing preference is the switcher's job, not the URL's.
  const urlLocale = localeFromPathname(pathname);
  if (urlLocale && cookieLocale === null) {
    response.cookies.set(LOCALE_COOKIE_NAME, urlLocale, {
      path: "/",
      maxAge: LOCALE_COOKIE_MAX_AGE,
      sameSite: "lax",
      // Readable by the in-page language switches, which write it client-side.
      httpOnly: false,
      secure: isProductionLike(),
    });
  }

  return response;
}

export const config = {
  // Run on document/API requests; skip static assets and images for performance.
  matcher: [
    "/books/:path*",
    "/interviews/:path*",
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:png|jpg|jpeg|gif|svg|webp|ico|woff2?|ttf|map)$).*)",
  ],
};
