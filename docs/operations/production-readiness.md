# Production Readiness Operations

Release must not be approved until every item below has an owner and a completed date.

## Runtime Environment

- `prisma/schema.prisma` uses PostgreSQL with separate Supabase runtime and migration URLs.
- Set `DATABASE_URL` to the Supavisor pooled runtime URL. For serverless deployments, use transaction mode on port `6543` with `pgbouncer=true`.
- Set `DIRECT_URL` to the Supavisor session-mode URL or direct Postgres URL on port `5432`; this is required for Prisma migrations and must not use transaction pooling.
- Set `BOOK_STORAGE_DRIVER=supabase` (production standard, audit M-7: page images 302-redirect to short-lived signed URLs instead of streaming every byte through the Next.js function). `remote` is supported but pays the function-streaming cost on every image view. Set `BOOK_STORAGE_BASE_URL`, `BOOK_STORAGE_WRITE_TOKEN`, and (supabase) `BOOK_STORAGE_BUCKET`.
- Set `RATELIMIT_TRUSTED_PROXY` for your platform unless deploying on Vercel (auto-detected via `VERCEL=1`); production startup fails closed without a trusted client-IP source (audit M-3).
- Optionally set `GEMINI_DAILY_CALL_LIMIT` as a daily AI budget circuit breaker (audit M-8).
- **Vercel Pro plan is required**: generation routes declare `maxDuration = 600` (Hobby caps at 300s), which the 30-page custom plan depends on. Also set `GEMINI_IMAGE_CONCURRENCY=4` so 30-page generation finishes with headroom (audit H-2).
- Set `EMAIL_DRIVER` (+ `RESEND_API_KEY`/`EMAIL_FROM` for resend) to enable the purchased-book recovery flow at `/recover` (audit H-1); the recovery API responds 503 until configured.
- Set strong, unique `BOOK_OWNER_SECRET` and `INTERVIEW_OWNER_SECRET` values with at least 32 characters.
- Set HTTPS `NEXT_PUBLIC_BASE_URL` and `NEXT_PUBLIC_SITE_URL`.
- Set `GEMINI_API_KEY`, all Stripe price IDs, `STRIPE_SECRET_KEY`, and `STRIPE_WEBHOOK_SECRET`.
- Configure one shared rate-limit store: Vercel KV, Upstash Redis REST, or `RATELIMIT_REDIS_REST_URL`/`RATELIMIT_REDIS_REST_TOKEN`.

## Data Protection

- Enable automated database backups and document the restore procedure in `docs/operations/database-backup-restore-runbook.md`.
- Test one restore into a non-production database before launch and record the restore evidence.
- Confirm remote book assets can be deleted by book/user request using `docs/operations/data-deletion-runbook.md`.
- Define retention for generated images, interview turns, checkout records, and webhook logs.
- Keep secrets only in provider secret storage; never commit real legal identity, Stripe keys, AI keys, or owner secrets.

## Global Launch

- Human-review Japanese legal disclosure, privacy policy, refund handling, and data deletion flow.
- Human-review English legal/privacy copy before accepting overseas customers.
- Configure Stripe Tax or equivalent tax handling before selling outside Japan.
- Confirm supported currencies, receipt language, refund terms, and customer support response process.
- Add jurisdiction-specific disclosures for each target country before launch in that country.

## Release Verification

- Run TypeScript, focused unit tests, Next build, and browser smoke tests for `/`, `/en`, `/en/legal`, `/en/legal/privacy`, `/shelf/new`, and `/qa/book-viewer`.
- Run Stripe test-mode checkout and webhook replay with the deployed preview URL.
- Verify security headers on the deployed URL, including CSP and HSTS.
- Verify mutating APIs reject cross-origin requests and owner-only resources return concealed `404` for non-owners.
