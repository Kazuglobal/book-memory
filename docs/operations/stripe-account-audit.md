# Stripe Account Audit

Last checked: 2026-12-02 (Plan B test price 反映)

Connected account:

- Display name: `globalbunny.jp`
- Account ID: `acct_1Q6O9BC4XG5f5gwP`

> Pricing change 2026-12-02 (Plan B + 無料2ページミニ絵本): 定額3プランを light ¥680 (6p) /
> standard ¥980 (10p) / premium ¥1,480 (16p)、カスタムを ¥200 + ¥80 × ページ数 (17–30p) に改定。
> アプリのコード(`constants.ts`)と `stripe:verify` は新価格を前提とする。
> `STRIPE_TAX_MODE=automatic` の場合は税込の Stripe Price が必要。作成は
> `node scripts/create-stripe-prices.mjs (--test|--live)` を使う。本番のリリース前検査と決済開始時に価格を照合する。
> 既に支払い済みのセッションで金額の不一致が見つかった場合は手動返金の審査に回る。

## Production (LIVE) Price IDs — Plan B 未反映 (要再作成)

以下は**旧価格のまま**で、Plan B 新価格（¥680 / ¥980 / ¥1,480）には未対応。本番デプロイ前に
`node scripts/create-stripe-prices.mjs --live` で新 Price を作成し、本番 env と下表を更新すること。

| Plan | Product | Product ID | Price ID (旧価格) | Amount | Currency | Type |
| --- | --- | --- | --- | ---: | --- | --- |
| Light | ライトプラン | `prod_UIRVGEku3FD9hD` | `price_1TJqcgC4XG5f5gwPl9N1uG1H` | 300 | JPY | one-time |
| Standard | スタンダードプラン | `prod_UIRXkUxbqmXZgo` | `price_1TJqe5C4XG5f5gwPQb1yRbyp` | 500 | JPY | one-time |
| Premium | プレミアムプラン | `prod_UIRXn6BA4Ec7nb` | `price_1TJqepC4XG5f5gwPrPYtItUS` | 980 | JPY | one-time |

## Local Test Price IDs — Plan B 新価格 (2026-12-02 作成・検証済み)

`node scripts/create-stripe-prices.mjs --test` で作成し、`node scripts/verify-stripe-config.mjs --test` で全項目 OK を確認済み。すべて `tax_behavior:inclusive` / `livemode=false`。
既存の test 用 product を継承。`.env.local` および staging Workers シークレットを下記 Price ID に更新して使用する。

| Plan | Product ID | Price ID | Amount | Currency | tax_behavior | Type |
| --- | --- | --- | ---: | --- | --- | --- |
| Light | `prod_UdqknUeZo1c3mk` | `price_1Ui4FsC4XG5f5gwPX7fgA6oA` | 680 | JPY | inclusive | one-time |
| Standard | `prod_UdqjGUIAMuuxry` | `price_1Ui4FtC4XG5f5gwPAsYAkTEZ` | 980 | JPY | inclusive | one-time |
| Premium | `prod_UdqhPJxVqqyQDY` | `price_1Ui4FtC4XG5f5gwPQPbzFULh` | 1480 | JPY | inclusive | one-time |

```dotenv
STRIPE_PRICE_LIGHT=price_1Ui4FsC4XG5f5gwPX7fgA6oA
STRIPE_PRICE_STANDARD=price_1Ui4FtC4XG5f5gwPAsYAkTEZ
STRIPE_PRICE_PREMIUM=price_1Ui4FtC4XG5f5gwPQPbzFULh
```

旧 test Price (2026-06-04 作成分): `price_1Tebg5C4XG5f5gwP8zTpCXVt` / `price_1Tebg5C4XG5f5gwP8yQ7rUpE` / `price_1Tebg6C4XG5f5gwPZS6DmpCi`（必要に応じて archive）。

## Remaining Dashboard Checks

The current connector can confirm account, product, and price data. These settings still need visual confirmation in the Stripe Dashboard or a broader Stripe API surface:

- Tax handling for Japan and every launch region.
- Customer receipt branding, support email, and statement descriptor.
- Refund policy text and internal refund operation owner.
- Production webhook endpoint URL and subscribed events.
- Live-mode Checkout smoke test after deployment.
- Idempotency replay of the same `checkout.session.completed` event after deployment.
