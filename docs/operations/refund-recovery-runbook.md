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

## 生成の取り残し検知(generation watchdog、review 2026-09-02 I-1/I-3)

- **実装**: `src/lib/generationWatchdog.ts` / `generationRecovery.ts`(判定は `src/lib/generationLiveness.ts`)
- **配線**: 10 分毎の cron `*/10 * * * *` → `GET /api/cron/generation-watchdog`。所有者の `/generate` ポーリングと verify も同じ判定を使う
- **心拍**: `Book.generationHeartbeatAt`(生成処理だけが書く。配信中は 1 分毎のキープアライブ + 各ページ・チャンク受け渡し・完了時)。`updatedAt` は使わない
- **再投入上限**: 1 冊あたり累計 3 回(`generationRequeueCount`)。Worker ごと落ちて DLQ 行きになる本の無限再投入を防ぎ、上限後は 12 分停止で失敗・返金
- **動作**: `status=generating` のまま本自身の最終シグナル(心拍 or 作成時刻)が 5 分以上古い本について
  - キュー全体の最新心拍が 5 分以内 → 他の本の処理中(順番待ち)とみなして何もしない(max_concurrency=1 のため)
  - キュー全体も 5 分以上止まっている → 1 回だけ再投入(`Book.generationRequeuedAt` の CAS で重複防止)
  - 再投入から 7 分たっても心拍がなく、キュー全体も 7 分止まり、本自身も 12 分以上止まっている → `failed` にして自動返金(まとめ払いは枠を戻す)
- **ログ**: `[GENERATION_WATCHDOG] scanned= requeued= failed= pendingSeatsReturned= pendingSeatsFailed=`、`[GENERATION_RECOVERY]`、`[STALE_GENERATION]`、失敗時 `[ALERT][generation_watchdog]` / `[ALERT][generation_requeue_failed]` / `[ALERT][pending_shelf_pack_sweep_failed]`。
  返金が失敗した分は `paid_generation_failed` になり、下の日次スイープが拾う。また、`shelfPackId != NULL AND amountYen = 0 AND status = 'pending' AND bookId IS NULL` のまま 15 分超滞留したシート決済も 10 分周期で回収して枠を返却する（RR-06）。
- **前提**: D1 マイグレーション `0003_generation_liveness.sql` / `0004_generation_requeue_count.sql` / `0005_payment_refund_review.sql` が適用済みであること。

---

## partial（一部の挿絵が未生成）の返金（2026-10-04 / RR3-05 更新 2026-11-29）

- 通常購入・一部画像の欠けた作り直しは、メールアドレスを識別情報に使わず、すべて手動審査に回す。決済は `paid` のまま `refundReviewStatus = 'required'` を永続化する（持ち主が部分完成本を削除しても `DELETE /api/books/[bookId]` が削除前に `required` を記録するため審査待ちから落ちない）。`[ALERT][partial_refund_review]` を監視する。
- 生成全体の失敗時の自動返金は維持する。まとめ払いはパック単位で直近30日に10件まで自動で枠返却する。超過は手動審査（`refundReviewStatus = 'required'`）。
- 日次スイープは保留を自動返金せず、3日を過ぎても `manualRequired` と `[ALERT][refund_sweep_unresolved]` に含める。手動審査で解決済み（`refundReviewStatus = 'resolved'`）にした決済は対象から外れる。
- ローカルDBでは `node scripts/list-stuck-refunds.mjs` で一覧を確認できる。Cloudflare D1では以下の読み取り専用SQLを実行する（本番では `--env production --remote`）。

```sql
SELECT p.id, p.stripeSessionId, p.stripePaymentIntent, p.shelfPackId, p.refundReviewStatus, p.createdAt
FROM Payment p
LEFT JOIN Book b ON b.id = p.bookId
WHERE p.status = 'paid'
  AND p.plan <> 'free'
  AND (
    p.refundReviewStatus = 'required'
    OR (
      p.refundReviewStatus <> 'resolved'
      AND b.status IN ('partial', 'failed')
      AND EXISTS (SELECT 1 FROM Page pg WHERE pg.bookId = b.id AND pg.imageStatus IN ('failed', 'pending'))
    )
  )
ORDER BY p.createdAt;
```

- 内容を確認し、正当な不具合なら Stripe ダッシュボードで該当決済を全額返金する。金額・決済 ID を照合してから `Payment.status = 'refunded', Payment.refundReviewStatus = 'resolved'` へ更新する（週次 `stripe-reconcile` も Stripe 全額返金検知時に両列を更新する）。二重返金を避け、Stripe との整合を確認する。まとめ払いは既存の枠返却手順を使う。
- 返金を否認する場合もサポートで個別に対応し、審査記録を残したうえで必ず `status = 'paid'` を条件に含めて更新し、**更新件数が 1 件であること（`changes` / `rows_written` = 1）を確認する**。自動返金処理が先に決済を確保して `paid_generation_failed` や `refunded` へ遷移済みの場合は審査状態だけ書き換えても進行中の返金は止まらないため、**更新件数が 0 件なら否認未成立**として扱い、直ちに `Payment.status` と Stripe / まとめ払いパックの実態を確認する。

```sql
-- 返金否認の確定（必ず status = 'paid' を条件に含め、更新件数 = 1 を確認する）
UPDATE "Payment"
SET "refundReviewStatus" = 'resolved', "updatedAt" = CURRENT_TIMESTAMP
WHERE "id" = '<paymentId>' AND "status" = 'paid';

-- 更新後の状態確認（0件更新だった場合は否認未成立: status と Stripe / ShelfPack を確認）
SELECT "id", "status", "refundReviewStatus", "stripePaymentIntent", "shelfPackId"
FROM "Payment"
WHERE "id" = '<paymentId>';
```

- `[ALERT][partial_refund_spike]` の急増監視を維持する。

---

## 自動再試行(返金リトライキュー)

- **実装**: `src/lib/refundSweep.ts` の `runRefundSweep()`
- **配線**: 日次 cron `GET /api/cron/refund-sweep`(`wrangler.jsonc` の `triggers.crons` → `custom-worker.ts` の `CRON_ROUTES`、毎日 03:00 UTC)
- **認証**: `CRON_SECRET`。Worker の `scheduled()` が cron 実行時に `Authorization: Bearer ${CRON_SECRET}` を付与。**本番で未設定なら 401 で fail-closed**(`[ALERT][cron_misconfigured]`)。
- **動作**: `paid_generation_failed` を最大200件スキャンし、各 Payment の返金を再試行(`retryRefundForFailedPayment`)。
  - `stripePaymentIntent` がある → Stripe 返金を最大3回リトライ。成功で `refunded` に更新。
  - `stripePaymentIntent` が無い → 自動返金不可。`[ALERT][refund_unavailable]` を出して**手動対応待ち**。
- 競合安全: 成功時のみ `refunded` へ遷移。二重 cron が走っても Stripe 側で二重返金は拒否される(`still_failed` 扱い)。

### 手動トリガ(任意)

```bash
curl -fsS -X POST https://<本番ドメイン>/api/cron/refund-sweep \
  -H "Authorization: Bearer $CRON_SECRET"
# => {"success":true,"data":{"partialRefundsIssued":N,"pendingSeatsReturned":N,"scanned":N,"refunded":N,"stillFailed":N,"manualRequired":N}}
```

---

## アラート(ログドレインで監視する行)

| ログ行 | 意味 | 一次対応 |
|--------|------|----------|
| `[ALERT][refund_sweep_unresolved]` | 日次掃き出し後も未解決の返金が残った | 下記「手動対応手順」 |
| `[ALERT][refund_unavailable]` | payment_intent 欠落で自動返金不可 | Stripe ダッシュボードで手動返金 |
| `[ALERT][refund_failed]` | リトライ後も Stripe 返金／シート返却が失敗 | Stripe／D1 の障害状況確認 → 再実行 |
| `[ALERT][pending_shelf_pack_sweep_failed]` | 滞留 pending まとめ払いシート決済の回収が失敗 | D1 障害状況確認 → 次回 watchdog / refund-sweep 確認 |
| `[ALERT][failed_book_unrefunded_deleted]` | 未返金の失敗本が削除され `refundReviewStatus='required'` へ退避された | 下記「手動対応手順」で返金審査 |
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

出力は3分類（スクリプトの表示順）:
- **Manual review required (partial or no payment_intent)**: 自動返金不可・または手動審査待ち。カード決済は `stripeSessionId` を使って Stripe ダッシュボードで返金し、まとめ払いシート保留は手動で枠返却を判断する。
- **Free mini-books (no payment; the daily sweep marks them failed)**: 無料ミニ絵本（`plan = 'free'`・¥0・決済 ID なし）が失敗処理の途中で止まった行。返金するものは無く、日次スイープが `failed` に直す。Stripe で返金しない。
- **Auto-retryable (cron will keep trying)**: 翌日の cron で自動再試行される（Stripe 決済および ¥0 まとめ払いシート返却）。障害が長引く場合のみ手動対応。

### 2. payment_intent 欠落分／手動審査分を対応

1. Stripe ダッシュボード → Payments で、一覧の `stripeSessionId`(Checkout Session)から該当 charge を開く。
2. 金額(`¥amountYen`)が一致することを確認して **Refund** を実行。
3. 返金後、当該 Payment の `status = 'refunded'` と `refundReviewStatus = 'resolved'` を更新（DB を直接、または Prisma Studio。返金を否認する場合は必ず `WHERE "id" = '<paymentId>' AND "status" = 'paid'` を条件に `refundReviewStatus = 'resolved'` を更新し、更新件数が 1 件であることを確認する。0 件なら自動返金が先に決済を確保済みのため否認未成立として扱い、Stripe / ShelfPack の状態を確認する）。
   - 注: このスクリプトは DB を書き換えない。返金・審査完了後の更新は手動。

### 3. 解消確認

- `node scripts/list-stuck-refunds.mjs` で対象が消えたことを確認。
- 翌日の cron で `[ALERT][refund_sweep_unresolved]` が出ないことを確認。

---

## Stripe 週次照合ジョブ(Payment 状態 vs Stripe 実態)

- **実装**: `src/lib/stripeReconcile.ts` の `runStripeReconciliation()`
- **配線**: 週次 cron `GET /api/cron/stripe-reconcile`(`wrangler.jsonc` → `CRON_ROUTES`、毎週月曜 04:00 UTC、`CRON_SECRET` で保護)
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
