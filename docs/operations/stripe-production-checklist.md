# Stripe Production Checklist

Use this checklist before enabling paid production traffic.

## Keys and Access

- Use a live restricted key (`rk_live_...`) where possible. A live secret key (`sk_live_...`) is acceptable only if a restricted key cannot cover the required API calls.
- Store Stripe keys only in the deployment provider's secret manager or environment variable store.
- Enable strong 2FA for every Stripe Dashboard user.
- Add an IP allowlist to production keys when the hosting provider has stable outbound IPs.
- Keep test, staging, and production keys separate.

## Products and Prices

- Live Products and Prices for the light, standard, and premium plans are recorded in `docs/operations/stripe-account-audit.md`.
- Set `STRIPE_PRICE_LIGHT`, `STRIPE_PRICE_STANDARD`, and `STRIPE_PRICE_PREMIUM` to the live IDs that match the current application prices. Update `docs/operations/stripe-account-audit.md` after confirming the new IDs.
- Inject those same production values and a live key with Prices read access into the release runner for the production preflight. See `docs/operations/cloudflare-deployment.md`.
- Confirm the custom plan's inline Checkout price uses the intended currency and tax treatment.
- Confirm receipts, invoice branding, support contact, refund policy, and dispute notification settings.

## Checkout

- Keep using Stripe Checkout Sessions for on-session one-time payments.
- Enable the payment methods and wallets required for each launch region in the Stripe Dashboard.
- Configure Stripe Tax or documented manual tax handling before selling outside Japan.
- Set `STRIPE_TAX_MODE=automatic` only after Stripe Tax is configured; otherwise keep `STRIPE_TAX_MODE=manual` and document the manual tax policy.
- Run a full live-mode penny test or equivalent internal production test before launch.

## Webhooks

- Create a production webhook endpoint for `/api/webhooks/stripe`.
- Subscribe at minimum to `checkout.session.completed`.
- Set `STRIPE_WEBHOOK_SECRET` to the production endpoint's `whsec_...` signing secret.
- Replay a test event from the Stripe Dashboard or CLI and confirm the payment row is processed once.
- Consider provider-level or edge allowlisting for Stripe webhook IP ranges.

## Checkout and Webhook Smoke Test

Run this after deployment and before public launch:

1. Set production `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_LIGHT`, `STRIPE_PRICE_STANDARD`, and `STRIPE_PRICE_PREMIUM`.
2. Run `npm run stripe:verify:live` in the production environment.
3. Create a real internal test interview and start Checkout for the light plan.
4. Complete Checkout with an internal test payment method or a minimal live-mode test transaction approved by the account owner.
5. Confirm the payment row moves from `pending` to `paid` or a processing state that creates the book exactly once.
6. Replay the same `checkout.session.completed` event once from Stripe and confirm idempotency: no duplicate book and no duplicate paid processing.
7. Confirm failures refund or move to the documented generation-failure state rather than silently succeeding.

## Incident Response

- Practice rolling the production key and webhook secret.
- Review Workbench request logs for the production key after launch day.
- Rotate keys immediately if any key is exposed or copied into a non-secret channel.
