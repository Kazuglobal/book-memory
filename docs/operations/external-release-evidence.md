# External Release Evidence

This file tracks release checks that cannot be proven by local code, tests, or the connected read-only Stripe checks alone.

Do not mark an item complete until the evidence field includes a provider job ID, dashboard URL, screenshot path, or operator-reviewed ticket.

## Remote Storage Delete and Lifecycle

Status: pending

Owner: production infrastructure operator

Required evidence:

- Production `BOOK_STORAGE_DRIVER=remote` environment name.
- A test book ID created in the production or staging provider.
- A successful `DELETE {BOOK_STORAGE_BASE_URL}/books/{bookId}` result, or application book deletion that invokes the same provider delete behavior.
- Confirmation that image URLs for the deleted book no longer expose generated images.
- Lifecycle/retention policy for generated image objects.

Evidence:

- Pending.

## Database Backup and Restore Drill

Status: pending

Owner: database operator

Required evidence:

- Production database provider backup setting and retention window.
- Restore target database name.
- Restore job ID or command transcript.
- Smoke-test result for reading shelves, interviews, books, payments, and share links from the restored database.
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
