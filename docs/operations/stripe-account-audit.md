# Stripe Account Audit

Last checked: 2026-06-04 (test price 値上げ反映)

Connected account:

- Display name: `globalbunny.jp`
- Account ID: `acct_1Q6O9BC4XG5f5gwP`

> Pricing change 2026-06-04 (commit `8b2610e`): 定額3プランを light ¥1,280 / standard ¥2,480 /
> premium ¥3,980 に値上げ。アプリのコード(`constants.ts`)と `stripe:verify` は新価格を前提とする。
> 新しい Stripe Price は `tax_behavior:inclusive` で作成すること(`STRIPE_TAX_MODE=automatic` 時に
> 必須。怠ると整合チェックで全決済が自動返金)。作成は `npm run stripe:create -- (--test|--live)`。

## Production (LIVE) Price IDs — 値上げ未反映 (要再作成)

以下は**旧価格(300/500/980)のまま**で、新価格には未対応。本番デプロイ前に
`npm run stripe:create -- --live` で新 Price を作成し、本番 env と下表を更新すること。

| Plan | Product | Product ID | Price ID (旧価格) | Amount | Currency | Type |
| --- | --- | --- | --- | ---: | --- | --- |
| Light | ライトプラン | `prod_UIRVGEku3FD9hD` | `price_1TJqcgC4XG5f5gwPl9N1uG1H` | 300 | JPY | one-time |
| Standard | スタンダードプラン | `prod_UIRXkUxbqmXZgo` | `price_1TJqe5C4XG5f5gwPQb1yRbyp` | 500 | JPY | one-time |
| Premium | プレミアムプラン | `prod_UIRXn6BA4Ec7nb` | `price_1TJqepC4XG5f5gwPrPYtItUS` | 980 | JPY | one-time |

## Local Test Price IDs — 新価格 (2026-06-04 作成)

`npm run stripe:create -- --test` で作成。すべて `tax_behavior:inclusive` / `livemode=false`。
既存の test 用 product を継承。`.env.local` を下記 Price ID に更新して使用する。

| Plan | Product ID | Price ID | Amount | Currency | tax_behavior | Type |
| --- | --- | --- | ---: | --- | --- | --- |
| Light | `prod_UdqknUeZo1c3mk` | `price_1Tebg5C4XG5f5gwP8zTpCXVt` | 1280 | JPY | inclusive | one-time |
| Standard | `prod_UdqjGUIAMuuxry` | `price_1Tebg5C4XG5f5gwP8yQ7rUpE` | 2480 | JPY | inclusive | one-time |
| Premium | `prod_UdqhPJxVqqyQDY` | `price_1Tebg6C4XG5f5gwPZS6DmpCi` | 3980 | JPY | inclusive | one-time |

```dotenv
STRIPE_PRICE_LIGHT=price_1Tebg5C4XG5f5gwP8zTpCXVt
STRIPE_PRICE_STANDARD=price_1Tebg5C4XG5f5gwP8yQ7rUpE
STRIPE_PRICE_PREMIUM=price_1Tebg6C4XG5f5gwPZS6DmpCi
```

旧 test Price (値上げ前): `price_1TeZ2t…` / `price_1TeZ29…` / `price_1TeZ0S…`(必要に応じて archive)。

## Remaining Dashboard Checks

The current connector can confirm account, product, and price data. These settings still need visual confirmation in the Stripe Dashboard or a broader Stripe API surface:

- Tax handling for Japan and every launch region.
- Customer receipt branding, support email, and statement descriptor.
- Refund policy text and internal refund operation owner.
- Production webhook endpoint URL and subscribed events.
- Live-mode Checkout smoke test after deployment.
- Idempotency replay of the same `checkout.session.completed` event after deployment.
