# Cloudflare Production Readiness

Release must not be approved until each external item has an owner, completion date, and evidence in `external-release-evidence.md`.

## Runtime

- Cloudflare Worker is built through OpenNext and `wrangler.jsonc` has a real D1 database ID, the private R2 bucket binding, static assets, observability, and both cron schedules.
- `migrations/0001_cloudflare_d1_baseline.sql`, `0002_gemini_daily_quota.sql` `0003_generation_liveness.sql` and `0004_generation_requeue_count.sql` (additive: `Book.generationHeartbeatAt` / `generationRequeuedAt` / `generationRequeueCount`, required by the generation watchdog — apply **before** deploying the Worker that reads them) are applied remotely. Partial unique indexes, payment/shelf-pack triggers, and the atomic daily provider counter are present.
- `DEPLOYMENT_TIER=staging|production`, `BOOK_STORAGE_DRIVER=r2`, `DEPLOYMENT_PLATFORM=cloudflare`, and `RATELIMIT_TRUSTED_PROXY=cloudflare` are enforced. Staging rejects live Stripe keys and production rejects test keys.
- R2 public access and public custom domains are disabled. Application image routes re-check owner/public-share access on every request.
- HTTPS `NEXT_PUBLIC_BASE_URL` and `NEXT_PUBLIC_SITE_URL`, live Stripe keys/prices/webhook secret, Gemini, legal, support, email, owner, engagement, recovery, shelf, and cron configuration are stored in Cloudflare secret/variable storage.
- Strong owner/engagement secrets are unique and at least 32 characters. Production startup rejects placeholders.
- D1 supplies the atomic rate-limit store; Redis/KV credentials are not required on Cloudflare.
- `GEMINI_IMAGE_CONCURRENCY` and a positive D1-enforced daily budget have explicit production values; quota lookup errors fail closed.

## Data protection

- The source database was reachable at cutover and its row/object counts were captured; no source was assumed empty because it was offline.
- The staged migration and all reconciliations in `cloudflare-data-migration.md` passed.
- A matching D1 export and R2 object backup exists, with mandatory per-object SHA-256, signed generation/cutover manifests, and retention recorded.
- A restore drill into new non-production D1/R2 resources passed without Stripe, email, cron, or Gemini side effects.
- Generated asset deletion and retention are reviewed.
- Secrets and customer exports are absent from Git and build artifacts.

## Product and payments

- Japanese/English legal, privacy, refund, data deletion, tax, receipt, and support flows are human-reviewed for every launch region.
- Stripe webhook endpoint subscribes to `checkout.session.completed`; live prices are JPY one-time prices with correct amounts.
- A staging checkout, webhook replay, duplicate replay, generation failure, automatic refund, and refund reconciliation were exercised.
- Book recovery email works and does not reveal whether an address has purchases.
- Shelf-pack purchase UI discloses that the shared URL is the accountless participation credential. The accepted bounded multi-browser redemption risk is recorded in `docs/security/accepted-risks.md` and must be revisited before raising pack limits or adding accounts.

## Release verification

- `npm audit --audit-level=high`, `npm run typecheck`, `npm test`, `npm run build:worker:staging`, and `npm run build:worker:production` pass.
- Local and remote D1 migration status is clean.
- Browser smoke tests cover `/`, `/en`, legal/privacy/support, shelf creation, interview, checkout, generation, owner book view, public share view, recovery, and deletion.
- CSP, HSTS, content-type, frame, and referrer headers are present on the deployed URL.
- Cross-origin mutations fail, owner-only resources return concealed 404s, disabled/expired shares revoke text and image access, and cron routes reject unauthenticated requests.
- The final security scan has no unresolved critical/high findings and every medium finding has a documented disposition.
