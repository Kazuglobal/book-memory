# Release Readiness Checklist

## Security

- [x] `docs/security/threat-model.md` has been reviewed for current product scope.
- [x] `codex-security` finding discovery and validation have no unresolved high-risk local findings.
- [x] Cookie-authenticated mutating API routes enforce same-origin requests.
- [x] Direct `/book/{bookId}` and `/interview/{interviewId}` access is owner-only.
- [x] Public book reading only works through live, public, unexpired `/share/{uuid}` links.
- [x] Stripe webhooks verify signatures and payment/session metadata before processing.
- [x] Stripe webhooks require `payment_status=paid` before starting book generation.
- [x] Checkout success fallback requires `payment_status=paid` before starting book generation.
- [x] Production Stripe config rejects test keys, malformed price IDs, and malformed webhook secrets.
- [x] Stripe price IDs can be verified against live/test mode, currency, active state, and expected amounts with `npm run stripe:verify`.
- [x] Production rate limiting requires a shared Redis/KV store and fails closed for sensitive scopes.
- [x] `BOOK_OWNER_SECRET` and `INTERVIEW_OWNER_SECRET` are required to be long non-placeholder production secrets.
- [x] Local secret pattern scan has no matches for common committed secret patterns.
- [x] Dependency audit has no findings with `npm audit`.

## Production Infrastructure

- [x] Production `DATABASE_URL` is guarded against SQLite.
- [x] Prisma datasource and migrations target PostgreSQL/Supabase.
- [x] Production `DIRECT_URL` is guarded against transaction pooling for Prisma migrations.
- [x] Production `BOOK_STORAGE_DRIVER` is guarded against `local`.
- [x] Book image storage has local and remote driver coverage for save and public URL resolution.
- [x] Remote book asset deletion has local tests for success, idempotent 404, and fail-closed behavior.
- [ ] Remote storage delete/lifecycle behavior is confirmed in the production provider. Track evidence in `docs/operations/external-release-evidence.md`.
- [x] Database backup and restore procedure is documented in `docs/operations/database-backup-restore-runbook.md`.
- [ ] Database backup and restore procedure is tested in the production provider. Track evidence in `docs/operations/external-release-evidence.md`.
- [x] Generated image deletion is covered by account/data deletion procedures in `docs/operations/data-deletion-runbook.md`.

## Global Readiness

- [x] Japanese and English UI paths are available for the public/legal/privacy surface.
- [x] Legal and privacy pages are available in Japanese and English.
- [x] Japanese and English legal pages disclose payment, delivery, and refund terms.
- [ ] Refund and data deletion operations are human-reviewed for every launch region. Track evidence in `docs/operations/external-release-evidence.md`.
- [x] Stripe account has active JPY one-time prices for light, standard, and premium plans.
- [x] Production Stripe Price IDs are recorded in `docs/operations/stripe-account-audit.md`.
- [x] Checkout supports explicit Stripe tax mode via `STRIPE_TAX_MODE`.
- [ ] Tax handling, receipts, refund policy, and launch-region payment settings are confirmed in Stripe/provider settings. See `docs/operations/stripe-production-checklist.md` and track evidence in `docs/operations/external-release-evidence.md`.
- [x] AI data-use disclosure is visible before shelf/interview entry.
- [x] Support contact is visible in Japanese and English, with a production monitoring owner required by runtime config.

## Book Experience

- [x] Cover rendering uses a dedicated cover treatment rather than only a flat page image.
- [x] Page turn animation works on desktop and mobile QA route.
- [x] `prefers-reduced-motion` users get a non-stuck reduced animation.
- [x] Browser QA screenshots cover authenticated book view and public share view with production-like local data. See `docs/qa/book-browser-qa.md`.
- [x] Browser QA covers local `/qa/book-viewer` desktop and mobile book view.

## Verification

- [x] `npm run build` (`next build --webpack`)
- [x] TypeScript no-emit check
- [x] Focused route/security tests
- [x] Full Vitest suite when practical
- [x] Stripe test-mode price IDs are verified against the connected Stripe API.
- [ ] Stripe test checkout and webhook using the live Dashboard endpoint or Stripe CLI. Track evidence in `docs/operations/external-release-evidence.md`.
- [x] Browser QA for primary public, English, legal/privacy, shelf creation, and QA BookViewer journeys
