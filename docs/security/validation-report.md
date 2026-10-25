# Security Validation Report

Date: 2026-10-25

## Security Scan Remediation & Publication Boundary Validation (2026-10-25)

- Completed remediation, PoC verification, and regression test validation for the four reportable Codex Security findings (`E-INT-001`, `E-GEM-001`, `E-GEM-002`, `E-REC-001`), the preview pre-auth asset load candidate (`E-INT-002`), and the public book edit/publication moderation boundary (`SEC-008`):
  - **E-INT-001 (Preview generation TOCTOU)**: Verified atomic pre-provider lease claim on `Interview.previewGeneratedAt`, 10-minute stale-lease reclamation, compare-on-claimAt storage commit, orphan preview asset deletion on lost lease, and lease cleanup on Gemini failure (`src/app/api/interviews/[interviewId]/preview/route.ts`, `src/__tests__/cover-preview-route.test.ts`).
  - **E-INT-002 (Preview image pre-auth BLOB load)**: Verified `GET /api/interviews/[interviewId]/preview/image` checks `ownerTokenSalt` and `assertCanEditInterview` before querying `previewStorageKey` or reading bytes from `bookAssetStorage`.
  - **E-GEM-001 (Gemini retry quota undercount)**: Verified `consumeGeminiQuota()` is charged immediately before every provider call across initial attempts, timeout retries, and JSON-parse retries (`src/lib/geminiClient.ts`, `src/lib/geminiImage.ts`, `src/__tests__/gemini-client-json.test.ts`).
  - **E-GEM-002 (Gemini raw response logging)**: Verified malformed JSON responses log only attempt count and `Response length`, never raw model output or canary strings (`src/lib/geminiClient.ts`, `src/__tests__/gemini-client-json.test.ts`).
  - **E-REC-001 (Recovery token replay)**: Verified v2 recovery tokens include a random `jti`, persist `jtiHash` in `RecoveryToken`, separate `GET /api/books/recover` confirmation redirect from `POST /api/books/recover/redeem` atomic one-time consumption (`consumedAt: null`), and reject concurrent/replayed redemptions (`src/lib/bookRecovery.ts`, `src/__tests__/book-recovery.test.ts`).
  - **SEC-008 (Public book edit & publication moderation boundary)**: Verified `src/lib/bookPublication.ts` and `src/lib/bookContentGuard.ts` enforce full-book moderation and atomic D1/Prisma content-snapshot guards across `editBookTitle`, `editBookPage`, `setBookShareVisibility`, `publishGeneratedBookD1`, `finalizeGeneratedBookD1`, and `finalizeRegeneratedBookD1` (`src/__tests__/book-publication.test.ts`).
- Offline PoC probes executed and passed:
  - `node security-scan-output/findings/preview-generation-toctou/poc/race-poc.mjs` (`vulnerable: providerCalls=5`, `fixed: providerCalls=1`)
  - `node security-scan-output/findings/gemini-retry-quota-undercount/poc/quota-retry-undercount.mjs` (`vulnerable quota units: 1`, `fixed quota units: 6`)
  - `node security-scan-output/findings/gemini-raw-response-logging/poc/static_logging_check.mjs` (`fixed logger emits metadata only`)
  - `node security-scan-output/findings/recovery-token-replay/poc/recovery-token-replay-probe.mjs` (`fixed: second redemption rejected (consumedAt enforced): true`)
- Upgraded `next` to `^16.4.2`, `react` / `react-dom` to `^19.3.1`, and `@react-three/fiber` to `^9.8.2`.
- Validation suite results:
  - `npm run typecheck` (`tsc --noEmit`): passed with 0 errors.
  - Focused security & publication Vitest suites (`cover-preview-route`, `gemini-client-json`, `book-recovery`, `book-publication`): 4 files, 60 tests passed.
  - Full Vitest suite: 156 files, 1,336 tests passed.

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
