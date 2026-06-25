# 返金リカバリ Runbook(滞留返金の自動再試行 + 手動対応)

監査 H-3 (Phase 1) 対応。決済後に生成が失敗し、**自動返金も完了しなかった** Payment(`status = paid_generation_failed`)を取りこぼさず回収するための運用手順。

関連: [監査ロードマップ](../audits/2026-06-11-pre-release-audit-roadmap.md) / [data-deletion-runbook](./data-deletion-runbook.md)

---

## 状態の意味

| status | 意味 | 対応 |
|--------|------|------|
| `paid` | 決済済み・生成待ち/生成中 | 通常 |
| `paid_generation_failed` | 金は受領したが生成失敗、**返金未完了** | 本 runbook の対象 |
| `paid_integrity_mismatch` | Webhook メタデータ不一致 | 別途 `[ALERT][payment_integrity_mismatch]` 参照 |
| `refunded` | 返金完了 | 完了 |

`paid_generation_failed` は「お金は取ったが、本も返金もない」最悪の状態。放置するとサポート・法務リスクになる。

---

## 自動再試行(返金リトライキュー)

- **実装**: `src/lib/refundSweep.ts` の `runRefundSweep()`
- **配線**: 日次 cron `GET /api/cron/refund-sweep`(`vercel.json` の `crons`、毎日 03:00 UTC)
- **認証**: `CRON_SECRET`。Vercel が cron 実行時に `Authorization: Bearer ${CRON_SECRET}` を付与。**本番で未設定なら 401 で fail-closed**(`[ALERT][cron_misconfigured]`)。
- **動作**: `paid_generation_failed` を最大200件スキャンし、各 Payment の返金を再試行(`retryRefundForFailedPayment`)。
  - `stripePaymentIntent` がある → Stripe 返金を最大3回リトライ。成功で `refunded` に更新。
  - `stripePaymentIntent` が無い → 自動返金不可。`[ALERT][refund_unavailable]` を出して**手動対応待ち**。
- 競合安全: 成功時のみ `refunded` へ遷移。二重 cron が走っても Stripe 側で二重返金は拒否される(`still_failed` 扱い)。

### 手動トリガ(任意)

```bash
curl -fsS -X POST https://<本番ドメイン>/api/cron/refund-sweep \
  -H "Authorization: Bearer $CRON_SECRET"
# => {"success":true,"data":{"scanned":N,"refunded":N,"stillFailed":N,"manualRequired":N}}
```

---

## アラート(ログドレインで監視する行)

| ログ行 | 意味 | 一次対応 |
|--------|------|----------|
| `[ALERT][refund_sweep_unresolved]` | 日次掃き出し後も未解決の返金が残った | 下記「手動対応手順」 |
| `[ALERT][refund_unavailable]` | payment_intent 欠落で自動返金不可 | Stripe ダッシュボードで手動返金 |
| `[ALERT][refund_failed]` | リトライ後も Stripe 返金が失敗 | Stripe の障害状況確認 → 再実行 |
| `[ALERT][cron_misconfigured]` | `CRON_SECRET` 未設定で cron 拒否 | env を設定し再デプロイ |
| `[ALERT][refund_sweep_error]` | sweep 自体がクラッシュ | エラー内容確認 → 再実行 |

> H-3 のインフラ側残作業: これらの `[ALERT]` 行に対するログドレイン/Sentry のアラートルール設定。

---

## 手動対応手順

### 1. 何が残っているか確認(読み取り専用)

```bash
node scripts/list-stuck-refunds.mjs        # 一覧
node scripts/list-stuck-refunds.mjs --json # 機械可読
```

出力は2分類:
- **Manual refund required (no payment_intent)**: 自動返金不可。`stripeSessionId` を使って Stripe ダッシュボードで返金する。
- **Auto-retryable (cron will keep trying)**: 翌日の cron で自動再試行される。Stripe が長く落ちている等で急ぐ場合のみ手動返金。

### 2. payment_intent 欠落分を手動返金

1. Stripe ダッシュボード → Payments で、一覧の `stripeSessionId`(Checkout Session)から該当 charge を開く。
2. 金額(`¥amountYen`)が一致することを確認して **Refund** を実行。
3. 返金後、当該 Payment の `status` を `refunded` に更新(DB を直接、または Prisma Studio)。
   - 注: このスクリプトは DB を書き換えない。返金後の status 更新は手動。

### 3. 解消確認

- `node scripts/list-stuck-refunds.mjs` で対象が消えたことを確認。
- 翌日の cron で `[ALERT][refund_sweep_unresolved]` が出ないことを確認。

---

## Stripe 週次照合ジョブ(Payment 状態 vs Stripe 実態)

- **実装**: `src/lib/stripeReconcile.ts` の `runStripeReconciliation()`
- **配線**: 週次 cron `GET /api/cron/stripe-reconcile`(`vercel.json`、毎週月曜 04:00 UTC、`CRON_SECRET` で保護)
- **目的**: webhook/verify/返金フローでは捕捉できない「DB と Stripe のズレ」を検出。
  - 直近30日・`stripePaymentIntent` を持つ Payment(`paid` / `paid_generation_failed` / `paid_integrity_mismatch` / `refunded`)を Stripe と突合。
  - **Stripe が全額返金済みなのに DB が未反映** → `refunded` へ**自己修復**(オペレーターが手動返金したケースを自動で整合。上記「手動対応手順」のステップ3 を自動化)。
  - **DB が `refunded` なのに Stripe は未返金** → 顧客に返金が届いていない可能性。`[ALERT][stripe_reconcile_mismatch]` を出し**手動レビュー**(自動反転はしない)。

### アラート(追加分)

| ログ行 | 意味 | 一次対応 |
|--------|------|----------|
| `[ALERT][stripe_reconcile_mismatch]` | DB=refunded だが Stripe 未返金 | Stripe で実態確認 → 必要なら再返金 |
| `[ALERT][stripe_reconcile_error]` | Stripe 照会に失敗 | Stripe 障害確認 → 翌週 or 手動再実行 |
| `[ALERT][stripe_reconcile_unresolved]` | 照合後に mismatch/error が残った(サマリ) | 上記2行の個別対応 |

### 手動トリガ(任意)

```bash
curl -fsS -X POST https://<本番ドメイン>/api/cron/stripe-reconcile \
  -H "Authorization: Bearer $CRON_SECRET"
# => {"success":true,"data":{"scanned":N,"healed":N,"mismatches":N,"errors":N}}
```

---

## なぜスクリプトは読み取り専用か

返金は不可逆な資金操作。自動リトライは状態遷移をテスト済みの `refundSweep.ts` に一本化し、手動オペレーションのスクリプトは「可視化」に限定することで、オペレーションミスによる二重返金・誤返金のリスクを排除している。手動返金は人間が Stripe ダッシュボードで金額確認の上で実行する。
