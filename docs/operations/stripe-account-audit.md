# Stripe Account Audit

Last checked: 2026-05-13 23:04:30 +09:00

Connected account:

- Display name: `globalbunny.jp`
- Account ID: `acct_1Q6O9BC4XG5f5gwP`

## Production Price IDs

Use these values in the production deployment environment:

| Plan | Product | Product ID | Price ID | Amount | Currency | Type |
| --- | --- | --- | --- | ---: | --- | --- |
| Light | ライトプラン | `prod_UIRVGEku3FD9hD` | `price_1TJqcgC4XG5f5gwPl9N1uG1H` | 300 | JPY | one-time |
| Standard | スタンダードプラン | `prod_UIRXkUxbqmXZgo` | `price_1TJqe5C4XG5f5gwPQb1yRbyp` | 500 | JPY | one-time |
| Premium | プレミアムプラン | `prod_UIRXn6BA4Ec7nb` | `price_1TJqepC4XG5f5gwPrPYtItUS` | 980 | JPY | one-time |

Production environment mapping:

```dotenv
STRIPE_PRICE_LIGHT=price_1TJqcgC4XG5f5gwPl9N1uG1H
STRIPE_PRICE_STANDARD=price_1TJqe5C4XG5f5gwPQb1yRbyp
STRIPE_PRICE_PREMIUM=price_1TJqepC4XG5f5gwPrPYtItUS
```

## Local Test Price IDs

The current local `.env.local` uses test-mode price IDs. These were verified through the Stripe API with `npm run stripe:verify -- --test`.

| Plan | Price ID | Amount | Currency | Type |
| --- | --- | ---: | --- | --- |
| Light | `price_1TKJ3BC4XG5f5gwPCMPMx3F9` | 300 | JPY | one-time |
| Standard | `price_1TKJ4cC4XG5f5gwP7FigOuz5` | 500 | JPY | one-time |
| Premium | `price_1TKJ4zC4XG5f5gwPLpf58NBE` | 980 | JPY | one-time |

## Remaining Dashboard Checks

The current connector can confirm account, product, and price data. These settings still need visual confirmation in the Stripe Dashboard or a broader Stripe API surface:

- Tax handling for Japan and every launch region.
- Customer receipt branding, support email, and statement descriptor.
- Refund policy text and internal refund operation owner.
- Production webhook endpoint URL and subscribed events.
- Live-mode Checkout smoke test after deployment.
- Idempotency replay of the same `checkout.session.completed` event after deployment.
