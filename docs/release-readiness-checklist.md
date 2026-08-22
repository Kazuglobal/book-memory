# Release Readiness Checklist

## Locally verifiable

- [x] Production architecture targets Cloudflare Workers, D1, and private R2.
- [x] Supabase runtime code, configuration, and PostgreSQL migration history are removed.
- [x] D1 migration applies locally with foreign keys, partial uniqueness, and payment/shelf-pack triggers.
- [x] Prisma `$transaction` is not used on D1 critical paths; D1 batches/triggers preserve atomicity.
- [x] D1 provides atomic shared rate limits and Cloudflare's client-IP header is the trusted source.
- [x] R2 assets are private and served only through owner/share-gated same-origin routes.
- [x] Production config rejects local/non-R2 storage, test Stripe keys, weak secrets, HTTP URLs, and missing legal/support values.
- [x] Cookie-authenticated mutations enforce same-origin requests and private IDs return concealed 404s.
- [x] Stripe signatures, paid status, metadata, amounts, types, and source books are verified before generation.
- [x] D1/R2 backup, restore, migration, rollback, and deletion procedures are documented.
- [x] Dependency audit has no high findings (`npm audit`: 0 vulnerabilities, 2026-08-14).
- [x] TypeScript, 1,040 Vitest tests, staging/production OpenNext Worker builds, and final security scan pass after the migration changes.
- [x] A fail-closed authenticated release preflight rejects placeholder resources, a missing production domain, missing remote secrets, resource identity mismatches, and pending D1 migrations.

## External evidence required

- [ ] Real D1 and R2 resources are provisioned and their IDs are recorded.
- [ ] Source data is reachable; row and object counts are migrated and reconciled.
- [ ] D1 plus R2 backup and restore drill passes in non-production resources.
- [ ] Cloudflare deployment and browser/header/access smoke tests pass.
- [ ] Stripe staging checkout, signed webhook, duplicate replay, refund, and live configuration checks pass.
- [ ] R2 deletion/lifecycle and share revocation are confirmed against the provider.
- [ ] Legal, tax, refund, deletion, and support operations are human-reviewed for every launch region.

Track provider IDs, commands, screenshots, dates, operators, and reviewers in `docs/operations/external-release-evidence.md`.
