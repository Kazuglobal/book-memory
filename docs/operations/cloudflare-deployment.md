# Cloudflare staged deployment

OpenNext runs the application on Workers. D1 stores relational rows and the private `BOOK_ASSETS` R2 binding stores every generated PNG. `wrangler.jsonc` defines independent `staging` and `production` environments because Wrangler vars, secrets declarations, D1 bindings, R2 bindings, and assets are not inherited by named environments.

Long-running book generation is delivered through the tier-specific Cloudflare Queue (`omoide-ehon-*-book-generation`) in bounded three-page jobs. The consumer is limited to one concurrent delivery and has a tier-specific DLQ (`*-book-generation-dlq`). Queue events call the authenticated internal `/api/internal/book-generation` bridge; the bridge reuses existing D1/R2 state so retries never regenerate completed images. A paid book remains `generating` until the final chunk, then becomes `completed` or `partial`.

## Release boundary

- Staging is `omoide-ehon-staging` on `workers.dev`, test Stripe, `omoide-ehon-staging-db`, and `omoide-ehon-staging-assets`.
- Production is `omoide-ehon`, live Stripe, `omoide-ehon-production-db`, and `omoide-ehon-production-assets`.
- Production has `workers_dev=false`. Add the approved custom-domain `routes` entry to `wrangler.jsonc` only when the domain is known and every production gate has passed.
- Never promote while the source PostgreSQL database/export is unavailable. An unreachable source is not evidence that it is empty.
- Next.js 16 Proxy is Node.js-only and the current stable OpenNext adapter does not support Node Middleware. Keep the deprecated Edge `src/middleware.ts` until adapter support lands; converting it to `src/proxy.ts` currently fails the Worker build gate.

## One-time staging provisioning

```bash
npx wrangler login
npx wrangler d1 create omoide-ehon-staging-db
npx wrangler r2 bucket create omoide-ehon-staging-assets
npx wrangler queues create omoide-ehon-staging-book-generation
npx wrangler queues create omoide-ehon-staging-book-generation-dlq
```

Copy the returned D1 ID into `env.staging.d1_databases[0].database_id`. Keep R2 public access and its public-development/custom domains disabled.

Declare each secret without printing it to the terminal or committing it:

```bash
npx wrangler secret put GEMINI_API_KEY --env staging
npx wrangler secret put BOOK_OWNER_SECRET --env staging
# Repeat for every env.staging.secrets.required entry.
```

Staging requires a test `sk_test_`/`rk_test_` key. Production requires a live `sk_live_`/`rk_live_` key. Both require HTTPS site URLs, R2, enforced nonce CSP, trusted Cloudflare client identity, independent owner/recovery/shelf/cron secrets, a positive D1-backed `GEMINI_DAILY_CALL_LIMIT`, legal values, and monitoring ownership. `DEPLOYMENT_TIER` is explicit in each environment. The outer Worker entry validates bindings and secrets before serving static or application traffic and returns 503 when configuration is invalid.

`NEXT_PUBLIC_BASE_URL` and `NEXT_PUBLIC_SITE_URL` must also be available to the Next build process because `NEXT_PUBLIC_*` values can be inlined. Use the exact `workers.dev` staging URL while building staging; use the approved custom domain while building production. Do not use a placeholder URL.

## Staging release

```bash
npm ci
npm audit --audit-level=high
npm run typecheck
npm test
npm run build:worker:staging
npm run db:migrate:staging
npm run deploy:staging
```

`deploy:staging` passes `--keep-vars`, so an upload cannot delete secrets already stored by Wrangler. The migration and image import procedure in `cloudflare-data-migration.md` must complete before data-bearing smoke tests.

Verify over HTTPS:

1. `/`, `/en`, `/legal`, `/legal/privacy`, and `/support` return the expected status.
2. CSP, HSTS, `X-Content-Type-Options`, frame, referrer, and permissions headers are present.
3. Non-owners receive concealed 404s for books, interviews, previews, and page images. Persisted R2 keys must embed the same authorized record IDs. Disabled/expired shares revoke both text and images without retaining a browser-cache copy.
4. Test Stripe checkout, signed webhook, duplicate replay, generation failure, refund, reconciliation cron, and refund cron all pass.
5. D1 contains only image keys and every key resolves to one private R2 PNG; raw R2 URLs are unavailable.
6. The Queue producer/consumer is present, `max_concurrency=1`, and a forced retry reaches the generation DLQ without leaving a paid book untracked. Confirm Queue Worker Logs show only `outcome=ok` for the 30-page smoke run.
7. Route Workers Logs entries beginning with `[ALERT][shelf_pack_rapid_consumption]` to the configured `SUPPORT_MONITORING_OWNER`. In staging, create three claims against one test pack within 60 seconds and verify the support notification contains only `packId`, `claims`, `windowSeconds`, and `action`. Also alert on `[ALERT][shelf_pack_monitoring_failed]`; either missing notification blocks release.
8. Record the Worker version, provider IDs, commands, alert delivery evidence, Queue/DLQ evidence, and smoke transcript in `external-release-evidence.md`.

## Production promotion

Provision production D1/R2 only after staging reconciliation passes. Put the old application in read-only mode, capture a final repeatable-read export, and compare it with the staging source manifest. If anything changed, build the production target from that final full snapshot so inserts, updates, and deletions are all represented.

Before `npm run deploy:production`:

1. Replace the production D1 placeholder with the real ID.
2. Add the exact custom-domain route and keep `workers_dev=false`.
3. Register live Stripe, Resend, final legal/contact, monitoring, HTTPS URL, owner, recovery, shelf, engagement, cron, and Gemini values under `--env production`.
4. Complete a same-generation D1/R2 backup and restore drill in new non-production resources.
5. Run the production Worker build and final security/diff scans.

### First production deploy (bootstrap)

The production Worker `omoide-ehon` does not exist until its first deploy, so the remote preflight cannot pass beforehand (it needs the Worker's secret names). Use the bootstrap script for that first deploy only:

```bash
# Production values live in an untracked file outside git (.env* is ignored).
npm run release:bootstrap:production -- --domain https://omoidana.com --env-file .env.production.local --account-id <cloudflare-account-id> --check-only
npm run release:bootstrap:production -- --domain https://omoidana.com --env-file .env.production.local --account-id <cloudflare-account-id>
```

The env file must contain `GEMINI_API_KEY`, live `STRIPE_SECRET_KEY` (`sk_live_`/`rk_live_`), the production `STRIPE_WEBHOOK_SECRET`, the three `STRIPE_PRICE_*` live Price IDs, the four `LEGAL_*` values, `RESEND_API_KEY`, and `EMAIL_FROM` (optionally `SUPPORT_MONITORING_OWNER`). The script:

1. Validates `wrangler.jsonc` against the production gate and checks that `--domain` matches the single custom-domain route.
2. Rejects test Stripe keys, `workers.dev` origins, and placeholder values. It sets both `NEXT_PUBLIC_*` URLs to the domain and generates fresh, independent owner/recovery/shelf/engagement/cron secrets.
3. Refuses to run if the production Worker already has secrets, so ownership tokens are never rotated, and refuses if remote D1 has pending migrations.
4. Asks you to type the hostname (skip with `--yes`). It then builds with the production `NEXT_PUBLIC_*` values, checks for private assets, and deploys with `--keep-vars --secrets-file`. The secrets file is a temporary 0600 file that is deleted afterwards.
5. Runs `release:preflight:production` against the new Worker.

Every later release uses `npm run deploy:production` with `NEXT_PUBLIC_BASE_URL`/`NEXT_PUBLIC_SITE_URL` set to the domain.

Run the authenticated fail-closed preflight immediately before either deploy:

```bash
npm run release:preflight:staging -- --account-id <cloudflare-account-id>
npm run release:preflight:production -- --account-id <cloudflare-account-id> --domain https://<approved-domain>
```

The preflight rejects placeholder D1 IDs, a missing or mismatched production custom-domain route, wrong tier/resource names, missing private R2/D1 bindings, missing cron or observability configuration, and missing remote Worker secret names. It then binds `whoami`, live `d1 info`, live `r2 bucket info`, and the remote D1 migration list to the configured environment. A passing local build is not a substitute for this authenticated gate.

Production rollback uses a previously uploaded Worker version. D1/R2 rollback restores one matching generation into new resources and rebinds only after reconciliation; never overwrite the only production database or bucket.

## Security release gates (2026-10-04)

Gitignore does not exclude public files from Next/OpenNext assets. Run assets:quarantine on workspaces containing legacy images; it preserves bytes and rejects conflicting copies or filesystem redirectors. Never upload storage/legacy-public/ as static assets. Local gated storage reads may use that private fallback. Hosted images must live in the private BOOK_ASSETS bucket with canonical database keys; legacy path-only records are concealed until migrated.

Build/deploy/upload scripts inspect both public/ and the freshly built .open-next/assets/. Any books/ or interviews/ directory blocks release. The outer Worker rejects those static URLs before asset dispatch; run_worker_first=true must remain enabled. Smoke tests must include synthetic /books/security-probe.png and /interviews/security-probe.png requests (404 with no-store), encoded variants, and gated image routes with owner, non-owner, live share, revoked share, and expired share.

Individual partial refunds now require manual review, including incomplete regenerations; full generation failures retain automatic refunds. Route [ALERT][partial_refund_review] and [ALERT][refund_sweep_unresolved] to support. Follow refund-recovery-runbook.md and partial-refund-staging-check.md. No schema migration is required for these security fixes.
