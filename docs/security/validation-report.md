# Security Validation Report

Date: 2026-08-11

## Cloudflare release security gate (2026-08-11)

- Formal Codex Security standard scan `f10bca1a-3f1b-491d-9a67-cb7c3184cfb5` completed with 2 High and 5 Medium findings before remediation.
- Both High findings were fixed: runtime and migration paths now bind every persisted R2 key to the authorized record IDs, and migration reads reject symlinks/reparse escapes while requiring regular contained files and SHA-256.
- Four Medium findings were fixed: Gemini uses an atomic D1 daily counter and fails closed; all 12 migrated tables use signed full-row digests; every R2 object requires SHA-256 in migration/backup evidence; and cutover evidence is signed and bound to tier, account, D1 ID/name, and R2 bucket.
- The remaining Medium ShelfPack identity limitation is explicitly accepted in `accepted-risks.md`, with a user-visible organizer warning, bounded D1 seat totals, rate limiting, an accountable role, and a review deadline.
- `0002_gemini_daily_quota.sql` passed an isolated local D1 exercise: calls 1 and 2 returned usage 1/2, call 3 returned no row, and stored usage remained 2.
- Wrangler/D1 file atomicity passed an isolated failure exercise: the second statement violated `AtomicGuard.ok`, the file command failed, and the first statement was absent afterward.
- A post-remediation Codex Security diff scan is required before this gate is marked closed.

The older Vercel/Supabase history below is retained as historical evidence and is superseded by the Cloudflare/D1/R2 release path for current deployment decisions.

Validated controls:
- CSRF boundary: unsafe API routes use `assertSameOriginRequest`; helper tests cover same-origin `Origin`, same-origin `Referer`, cross-origin rejection, and missing-header rejection when a public base URL is configured.
- IDOR boundary: private interview/book routes continue to use owner-token validation and return concealed `404` responses for non-owners.
- Stripe boundary: checkout uses configured base URL instead of request host; webhook route remains separate from browser CSRF checks and relies on Stripe signature verification.
- Production startup gate: Cloudflare production requires the D1/R2 deployment selectors, rejects local/non-R2 storage, HTTP public URLs, weak owner secrets, test/malformed Stripe configuration, and missing Gemini, legal, support, or trusted client-IP configuration.
- Cloudflare persistence: relational data uses the `DB` D1 binding, generated PNGs use the private `BOOK_ASSETS` R2 binding, and preview bytes are never stored inside a D1 row.
- D1 atomicity: critical multi-row flows use native D1 batches and database triggers because Prisma D1 `$transaction` does not provide ACID semantics. Rate limits use a one-statement D1 UPSERT rather than eventually-consistent Workers KV.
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
