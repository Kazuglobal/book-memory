# Security Validation Report

Date: 2026-05-13

Validated controls:
- CSRF boundary: unsafe API routes use `assertSameOriginRequest`; helper tests cover same-origin `Origin`, same-origin `Referer`, cross-origin rejection, and missing-header rejection when a public base URL is configured.
- IDOR boundary: private interview/book routes continue to use owner-token validation and return concealed `404` responses for non-owners.
- Stripe boundary: checkout uses configured base URL instead of request host; webhook route remains separate from browser CSRF checks and relies on Stripe signature verification.
- Production startup gate: production rejects non-PostgreSQL database URLs, transaction-pooled `DIRECT_URL` values for Prisma migrations, local storage, missing remote storage credentials, HTTP public URLs, weak owner secrets, missing rate-limit store, missing Gemini, Stripe, and legal disclosure envs.
- Global-readiness surface: English public/legal/privacy pages exist, and the Japanese shelf creation path now discloses external AI processing before data entry.
- Book experience: cover DOM/CSS includes spine, corners, page block, paper texture, and a local QA route at `/qa/book-viewer` for realistic cover/page-turn smoke testing.

Commands run:
- `node node_modules\typescript\bin\tsc --noEmit`
- `node node_modules\vitest\vitest.mjs run src\__tests__\api-security.test.ts src\__tests__\appConfig.test.ts src\__tests__\shelf-create-form.test.ts src\__tests__\interview-route.test.ts src\__tests__\interview-access-route.test.ts src\__tests__\book-route.test.ts src\__tests__\book-share-route.test.ts src\__tests__\checkout.test.ts src\__tests__\shelf-api.test.ts`
- `node node_modules\vitest\vitest.mjs run src\__tests__\api-security.test.ts src\__tests__\appConfig.test.ts src\__tests__\remote-book-asset-storage.test.ts src\__tests__\book-storage-config.test.ts src\__tests__\local-book-asset-storage.test.ts src\__tests__\next-config.test.ts src\__tests__\i18n.test.ts src\__tests__\book-viewer-layout.test.ts src\__tests__\page-turn-overlay.test.ts src\__tests__\interview-route.test.ts src\__tests__\interview-access-route.test.ts src\__tests__\book-route.test.ts src\__tests__\book-share-route.test.ts src\__tests__\checkout.test.ts src\__tests__\shelf-api.test.ts`
- `node node_modules\next\dist\bin\next build`

Result:
- TypeScript no-emit passed.
- Focused route/config/API security tests passed: 8 files, 124 tests.
- Expanded focused suite passed: 15 files, 156 tests.
- A direct run of `src/__tests__/shelf-create-form.test.ts` hit a sandbox-only `/@fs/C:/Users/...` path resolution issue.
- 2026-05-13 rerun after disk space recovered:
  - TypeScript no-emit passed.
  - Expanded focused suite passed: 15 files, 156 tests.
  - Next production build passed and generated 21 static pages.
  - Build warnings remained for webpack cache snapshot and stale Browserslist data; neither blocked compilation.
- 2026-05-13 Next.js security upgrade:
  - Upgraded to Next.js 16.2.6 and React 19.2.6.
  - Upgraded `@react-three/fiber` and `@react-three/drei` for React 19 compatibility.
  - Updated App Router dynamic page/route params to the async params API required by Next.js 16.
  - `npm audit --audit-level=high` passed.
  - Added an npm `overrides.postcss` pin so Next's nested PostCSS resolves to `8.5.14`.
  - Full `npm audit` passed with `found 0 vulnerabilities`.
  - Full Vitest suite passed with `--exclude tmp-stripe-generation-check.spec.ts`: 41 files, 312 tests.
  - `npm run build` passed using `next build --webpack`; Turbopack build hit a Windows workspace-root/distDir internal error, so the release build script pins webpack.
  - `npx update-browserslist-db@latest` updated `caniuse-lite` to `1.0.30001792`; the build still prints a Browserslist age warning because the session date is 2026-05-13 and no newer browser DB is available from npm.
  - TypeScript no-emit passed after build.
- 2026-05-14 review/fix rerun:
  - `npm run lint` passed; this now runs `tsc --noEmit` because Next.js 16 no longer supports `next lint`.
  - Focused security/config tests passed: 3 files, 53 tests.
  - Full Vitest suite passed without excluding temporary specs: 41 files, 330 tests.
  - `npm run build` passed using `next build --webpack` and generated 22 static pages.
  - `npm audit --audit-level=high` passed with `found 0 vulnerabilities`.
  - The temporary Stripe generation Playwright spec was removed so it cannot be picked up by Vitest or committed.
- 2026-05-14 Supabase PostgreSQL migration:
  - Prisma datasource changed from SQLite to PostgreSQL with separate `DATABASE_URL` and `DIRECT_URL`.
  - SQLite migration history was replaced with a fresh PostgreSQL baseline migration for Supabase.
  - The baseline migration enables RLS on app tables and revokes table access from Supabase `anon` and `authenticated` roles.
  - `prisma validate` passed with Supabase-style PostgreSQL URLs.
  - `npm run lint` passed.
  - Focused security/config tests passed after rerun: 3 files, 54 tests.
  - Full Vitest suite passed with `--testTimeout=15000`: 41 files, 331 tests.
  - `npm run build` passed using `next build --webpack` and generated 22 static pages.
  - `npm audit --audit-level=high` passed with `found 0 vulnerabilities`.
- Browser QA on `http://localhost:3000` passed for `/`, `/en`, `/en/legal`, `/en/legal/privacy`, `/shelf/new`, and `/qa/book-viewer`.
  - All checked pages returned HTTP 200 and produced no captured console errors/page errors.
  - `/shelf/new` displayed the external AI and sensitive-information disclosure before submission.
  - `/qa/book-viewer` displayed the realistic cover treatment and successfully turned from cover to page view on desktop and mobile viewport.
  - Browser QA was rerun after the Next.js 16 upgrade with the same pass result.

Required pre-release manual validation:
- Confirm production env values in Vercel or hosting provider.
- Confirm managed database backup and restore drill.
- Confirm remote asset storage write/read/delete policy and object lifecycle.
- Run Stripe test-mode checkout and webhook verification using production-like callback URLs.
- Complete legal review for Japan and target overseas jurisdictions.
