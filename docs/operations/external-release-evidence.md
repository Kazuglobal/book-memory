# External Release Evidence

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

- Pending.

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

- Pending.
