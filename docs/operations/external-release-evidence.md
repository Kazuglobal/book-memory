# External Release Evidence

## Reunion film and staging sync — 2026-12-13

- The staging release on December 12 had Next build ID `ELixVaZUweptj0iIrqBhF`. Its matching checkout included Vertex image generation changes beyond the December 10 Git record. Commit `015c581` captures those changes. Use `a223f87` on `codex/reunion-staging-sync` for the app with the reunion LP, film and byte-range support.
- [Staging](https://omoide-ehon-staging.globalbunny.workers.dev/) runs `omoide-ehon-staging` version `1276f8c7-97cf-4b99-a058-ce546437d5b3` at 100%. Previous version `63a44852-e85d-4a80-9faf-cbbbc7a193ec`. All 41 binding names matched. D1 migrations were current. The rendered Japanese and English terms, privacy, disclosures, support and Japanese shelf creation text matched the previous release.
- [Public site](https://omoidana.com/) runs `omoidana-review-site` version `09651469-c2ab-4493-8ce4-f4b2ba530e74` at 100%. Previous version `f747c7d3-ddf8-43d4-a899-ec4edb8a9f1d`. Exported eight public pages from the production build using `ops/prelaunch/build-public-front.mjs`. Japanese and English terms, privacy and support matched staging. The production disclosure on request remained unchanged. Both alternate domains preserved the path and query on redirect. Both environments returned 206 for a partial MP4 request.
- Production app launch remains pending. The public site still returns 503 for shelf creation and 404 for the books API. The separate `omoide-ehon` Worker had four of 23 required secret names. Production Stripe verification lacked a live key in the release process. No live payments, external generation requests or recovery email deliveries were tested.

## Book profiles and dependency fixes staging release — 2026-12-10

- Deployed source commit `80e8bc3` to `omoide-ehon-staging` at 100%. The active Worker version is `e9d4a3fe-f3df-41fe-b20a-5003687b28ce` and the rollback version is `0125beb6-dd9e-461d-8d38-0371195ccbc8`.
- Cloudflare account `64a7afb6120cc316b618480f4a17cc21`. Applied `0011_book_profile.sql` to staging D1 `omoide-ehon-staging-db` (`73778563-4b38-4b61-a9f5-8689a4195b0b`). Authenticated release preflight verified D1, private R2 bucket `omoide-ehon-staging-assets`, required Worker secret names, and migration status. The version upload used `--keep-vars`.
- `npm audit --audit-level=high` passed with zero Critical and High findings. All 1,883 unit and route tests, the staging Worker build and type checks, and the local Chromium profile flow passed.
- The version preview and the active [staging URL](https://omoide-ehon-staging.globalbunny.workers.dev/) served the Japanese and English profile copy with HTTP 200. `/api/books`, `/legal`, `/legal/privacy`, and `/support` returned 200. The home page carried the expected security headers. A private-asset probe, a non-owner book request, and the disabled QA route returned 404.
- On both URLs, a synthetic book returned its profile and SNS URL with `Cache-Control: private, no-store` while sharing was active. Revoking it returned 403, and expiring its link returned 410. The fixtures were deleted after each check.

## Dependency advisory cleanup staging release — 2026-10-04

- Active version: `1f1ceddb-e1e0-4032-93ab-3049e9e1da92` at https://omoide-ehon-staging.globalbunny.workers.dev/; rollback target: `455d1400-0b44-406e-8e0b-3fe896820cb6` (includes original security fixes). Existing secrets retained with --keep-vars.
- npm audit: 0 vulnerabilities in all severity levels; Prisma generate and TypeScript passed; Vitest: 155 files / 1,315 tests passed with --maxWorkers=2.
- Tailwind 4.3.3 / @tailwindcss/postcss 4.3.3, esbuild 0.28.2, scoped Prisma config deepmerge-ts 8.0.2 override. Minimum browsers: Safari 16.4 / Chrome 111 / Firefox 128.
- Final staging Worker build, private asset check, and authenticated release preflight passed. HTTPS home/en/legal/privacy/support/shelf creation returned 200; legacy paths and encoded variants/internal bridge returned 404/no-store. Chrome 375px/1440px showed no horizontal overflow and input focus ring/border were verified; captures are in ignored .reports/dependency-upgrade/staging-375.png and staging-1440.png. No database migration or production deployment.

## Security fix staging release — 2026-10-04

- User chose staging completion; production credentials will be configured later.
- Original security-fix staging version: `455d1400-0b44-406e-8e0b-3fe896820cb6` at `https://omoide-ehon-staging.globalbunny.workers.dev/`. Previous active version: `db03f4cf-7e37-4a88-b34b-7ee12d445619` (does not include the new security fixes).
- Authenticated staging preflight passed: expected account, D1/R2 identities, required secret names, and no pending migrations. Deployment retained secrets with `--keep-vars`.
- Full Vitest: 154 files / 1,313 tests passed. TypeScript and production/staging Worker builds passed. Source and built static assets contain no `books/` or `interviews/` private directories; 106 legacy local images were preserved in `storage/legacy-public/`.
- HTTPS smoke passed: `/`, `/en`, `/legal`, `/legal/privacy`, `/support` returned 200 with security headers on the homepage. Synthetic legacy book/preview paths and percent-encoded variants returned 404 with `Cache-Control: no-store`; public internal bridge returned 404, unauthenticated refund cron returned 401, synthetic non-owner image API returned 404.
- Individual partial-generation refunds require manual review. Incomplete regeneration remains terminal `partial`, preserving the original latest book and preventing duplicate/terminal queue deliveries from bypassing review. Full failure auto-refunds and per-pack seat returns remain supported.
- No real payment or Gemini generation was performed on this release. See `docs/review/security-release-2026-10-04.md` for priorities, dependency advisory resolution, and production resume requirements.
- Production preflight confirmed D1/R2 but stopped because Worker `omoide-ehon` is not registered. Local Stripe is test mode; production Resend/sender/monitoring settings need configuration. Production was not deployed.

This file tracks release checks that cannot be proven by local code, tests, or the connected read-only Stripe checks alone.

Do not mark an item complete until the evidence field includes a provider job ID, dashboard URL, screenshot path, or operator-reviewed ticket.

## Cloudflare Provisioning and Deployment

Status: pending

Required evidence:

- Cloudflare account ID, D1 database name/ID, private R2 bucket name, Worker version, and deployment URL.
- Remote D1 migration list and deployed Worker version IDs.
- HTTPS/header/access-control smoke-test transcript.

Evidence:

- 2026-08-11 local implementation: `wrangler.jsonc` contains isolated staging/production bindings and fail-closed deployment tiers; D1 IDs remain placeholders.
- 2026-08-14 post-fix Codex Security diff scan `e6609d1e-7a57-4857-b1ca-4b9387ea84f6` sealed with Critical 0 / High 0 / Medium 0 / Low 1. The Low snapshot finding was fixed in the working tree and the focused plus full 1,040-test suites passed.
- 2026-08-14 staging and production Wrangler dry-runs succeeded; upload size was 9,432.12 KiB (1,902.43 KiB gzip) with the expected D1, private R2, assets, and tier vars.
- 2026-08-14 Cloudflare OAuth callback and device authorization were attempted. The stored token is expired and neither flow received user authorization, so no provider resource was created or changed.
- Pending: successful Wrangler authentication is required before resources can be created, secrets registered, or the Worker deployed.
- 2026-09-23 staging: Wrangler authenticated; staging D1 `omoide-ehon-staging-db` (`73778563-4b38-4b61-a9f5-8689a4195b0b`), private R2 `omoide-ehon-staging-assets`, queues + DLQ provisioned; migrations 0001–0004 applied; Worker deployed.
- 2026-09-27 staging: `release:preflight:staging` passed (account `64a7afb6120cc316b618480f4a17cc21`). Deployed `omoide-ehon-staging` version `1f775bf4-84e9-4638-8205-ba8410d0d7b2` (rollback: `5769f17b`). HTTPS/header/access smoke passed (internal/dev/QA routes 404, cron 401). Transcript: `docs/review/release-fix-queue-2026-09-27.md` §11–§12.
- 2026-09-28 production: domain `omoidana.com` (+ `omoidana.app`) registered at Cloudflare Registrar, zones active on Cloudflare nameservers; `env.production.routes` set to the single custom domain `omoidana.com`. Production D1 `omoide-ehon-production-db` already has migrations 0001–0004 applied (2026-09-23 14:08, verified from `d1_migrations`; 0 rows in Book/Payment/Shelf/Interview). Production queues + DLQ exist. The production Worker `omoide-ehon` does not exist yet — it will be created by the first deploy together with all secrets (`--secrets-file`).
- 2026-10-02 UX queue release attempt: local production preflight passed (`--local-only --domain https://omoidana.com`), and the Next.js production build passed. The remote production preflight stopped before provider checks because this Windows environment lacks `@napi-rs/keyring` for Wrangler authentication; the Cloudflare Worker build also stopped while resolving `open-next.config.ts` with a sandbox access-denied error. No production deployment or remote smoke test was performed.
- 2026-10-02 elevated local verification: OpenNext's staging Worker build completed and generated `.open-next/worker.js`. Authenticated staging preflight passed: D1/R2 identities, Worker secret names, and remote migrations verified. Authenticated production preflight verified the account and production D1/R2 identities, then stopped at `Worker "omoide-ehon" (env: production) not found`; no production Worker or secrets exist yet. These results supersede the local access errors in the preceding attempt. No deployment was performed.
- 2026-10-02 staging deployment of commit `1ed3fcbbe25c2c54185d981cb9173bf5fb0bc848`: authenticated preflight passed for account `64a7afb6120cc316b618480f4a17cc21` (staging D1/R2 identity, secret names, migrations). `deploy:staging` used the exact staging HTTPS URL for both `NEXT_PUBLIC_BASE_URL` and `NEXT_PUBLIC_SITE_URL` and retained existing secrets with `--keep-vars`. Active Worker version `c5445dfb-ec14-44ec-b537-06f962f5cc1e` at `https://omoide-ehon-staging.globalbunny.workers.dev/`; previous active version for rollback: `88b0988f-8524-4c93-917f-8ae23e4f1d70`. HTTPS smoke: `/`, `/en`, `/legal`, `/legal/privacy`, `/support` returned 200; `/api/dev/simulate-payment`, `/qa/shelf-3d`, `/api/internal/book-generation` returned 404; unauthenticated `/api/cron/refund-sweep` returned 401. CSP, HSTS, nosniff, frame, referrer, and permissions headers were present. Browser observation confirmed the LP text `基本5問・約3分` and the shelf creation screen; screenshots: `docs/review/screenshots/staging-2026-10-02-lp.jpg`, `docs/review/screenshots/staging-2026-10-02-shelf-create.jpg`. Payment/webhook/generation were not re-run on this version.

## R2 Delete and Lifecycle

Status: pending

Owner: production infrastructure operator

Required evidence:

- Production `BOOK_STORAGE_DRIVER=r2` binding and private bucket name.
- A test book ID created in the production or staging provider.
- A successful application book deletion that removes the complete `books/{bookId}/` prefix.
- Confirmation that image URLs for the deleted book no longer expose generated images.
- Lifecycle/retention policy for generated image objects.

Evidence:

- 2026-08-11 tooling implemented: repeatable-read PostgreSQL export, signed all-table row digests, record-bound object keys, symlink-safe SHA-256 object handling, tier/resource-bound reconciliation, D1 import generation, private R2 upload, and signed same-generation D1/R2 backup.
- Pending: the source database is currently unreachable, so no source snapshot ID/counts exist and production cutover remains blocked.

## Production Email Delivery (Cloudflare Email Service)

Status: pending

Owner: production infrastructure operator

Required evidence:

- Cloudflare Workers Paid plan active on the production Cloudflare account (Workers Free limits Email Service sends to Verified Destination Addresses only and rejects arbitrary buyer addresses with `E_RECIPIENT_PLAN_RESTRICTED`).
- Sending domain matching `EMAIL_FROM` (e.g. `omoidana.com`) onboarded to Cloudflare Email Sending (`npx wrangler email sending list` / `npx wrangler email sending settings <domain>`) with SPF, DKIM, and DMARC verified.
- Live book-recovery email delivered via `/api/books/recover` from the target production/preview Worker version (`npm run upload:production` Version Preview URL, recording the tested Worker Version ID) to an **unverified external recipient address** (an address NOT registered under Cloudflare Email Routing → Destination Addresses), proving arbitrary buyers receive server-generated recovery links. `npm run deploy:production` enforces this gate and blocks deployment until `Status: verified` is recorded.

Evidence:

- Workers Paid plan: pending
- Sending domain: pending
- Unverified external recipient recovery delivery: pending

## D1/R2 Data Migration and Restore Drill

Status: pending

Owner: database operator

Required evidence:

- Source export ID plus per-table and object counts.
- Production D1 export/R2 snapshot retention window.
- Restore target D1 database and R2 bucket names.
- Restore job ID or command transcript.
- Reconciliation and smoke-test results for rows, payment totals/statuses, shelves, interviews, books, payments, share links, preview/page images, and R2 manifests.
- Confirmation the restore target cannot send production email, Stripe calls, AI generation, or webhooks.

Evidence:

- 2026-09-27: **Not applicable.** There is no legacy PostgreSQL production data (new launch, business decision 2026-09-27), so no source export, migration, or reconciliation is required. The same-generation D1/R2 backup and restore drill on the production resources is still required before cutover.

## Refund and Data Deletion Human Review

Status: pending

Owner: product/legal operator

Required evidence:

- Launch-region list.
- Operator review of `docs/operations/data-deletion-runbook.md`.
- Operator review of refund text in `/legal`, `/en/legal`, `/support`, and `/en/support`.
- Region-specific exceptions or additional disclosures, if any.

Evidence:

- Pending.

## Stripe Dashboard Settings

Status: pending

Owner: Stripe account operator

Required evidence:

- Stripe Tax decision: `manual` or `automatic`.
- If automatic, evidence that Stripe Tax is configured for each launch region and production `STRIPE_TAX_MODE=automatic`.
- Receipt branding and support email screenshot or dashboard URL.
- Statement descriptor/support contact confirmation.
- Refund policy confirmation.
- Enabled payment methods for each launch region.

Evidence:

- Connected account and Price/Product evidence: `docs/operations/stripe-account-audit.md`.
- Pending for tax, receipts, branding, support, refund policy, and payment method settings.
- 2026-09-27 finding: the test-mode account had **no webhook endpoint**, so `checkout.session.completed` was never delivered (`pending_webhooks=0`). Book purchases still completed through `/api/checkout/verify`, but shelf packs stayed `pending`. Test-mode endpoint `we_1UKG9kC4XG5f5gwPQqGKTUK7` (staging URL, `checkout.session.completed`) was created and its signing secret stored as staging `STRIPE_WEBHOOK_SECRET`; pending pack events were resent and processed. **A live-mode endpoint for the production URL must be created the same way before launch.**

## Stripe Production Checkout and Webhook Replay

Status: pending

Owner: release operator

Required evidence:

- Deployment URL.
- Production webhook endpoint URL ending in `/api/webhooks/stripe`.
- Subscribed Stripe event list including `checkout.session.completed`.
- `npm run stripe:verify:live` output from the production environment.
- Test Checkout session ID.
- Stripe PaymentIntent ID.
- Webhook event ID.
- Replay result proving no duplicate book or duplicate payment processing.

Evidence:

- 2026-09-27 staging (test mode): webhook delivery verified end-to-end for shelf packs (3 resent events → packs `paid`, signature verified). Production checkout and replay remain pending the production domain and live endpoint.
- 2026-10-02 local verification: `node scripts/verify-stripe-config.mjs --live --local-config-only` found a test-mode Stripe key, so live-mode price verification cannot run from this checkout. This does not establish the production Worker's eventual Stripe configuration.
