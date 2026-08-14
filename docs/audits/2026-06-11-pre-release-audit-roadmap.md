# 改善ロードマップ(2026-06-11 包括監査)

親ドキュメント: [包括監査報告書](2026-06-11-pre-release-comprehensive-audit.md) / [問題一覧](2026-06-11-pre-release-audit-findings.md)

各フェーズのチェックボックスは進捗管理に使うこと。指摘番号(H-x / M-x / L-x)は問題一覧に対応。

---

## Phase 0 — リリース停止レベル(リリース前必須)

- **目的**: 「売って大丈夫」の最低線を満たす
- **期待効果**: 返金ループ・法務不一致・無監視運用の3大事故を遮断
- **リスク**: ほぼなし(縮小方向の変更のみ)
- **工数**: 2〜4人日
- **優先順位**: 最高

### 作業

- [x] **(H-2)** maxPages を 40→20 に引き下げ済み(2026-06-11)。40p の実測は将来の上限引き上げ時に実施
- [x] **(H-4)** ShareDialog に公開/非公開トグル UI を実装(2026-06-11)
- [ ] **(H-3)** Sentry 導入 + ログドレイン配線(インフラ作業のみ残。コード側の [ALERT] 構造化ログは 2026-06-11 実装済み)
- [x] **(M-1)** join 画面に公開範囲の明示と同意チェックボックスを追加(2026-06-11)
- [ ] 不明点の事実確認: Supabase バックアップ/PITR 設定、ログドレインの基盤側設定（インフラ側の確認が残）
  - [x] **join 画面の現行文言を確認(2026-06-13)** — `ShelfJoinForm.tsx` に①公開範囲の明示(「本棚のURLを知っている全員に自動公開」+「共有設定からいつでも非公開」)②同意チェックボックス③未同意時は参加ボタン無効、が実装済み。テスト `shelf-join-form.test.tsx` の M-1 ケースで担保。**不足なし=追加修正不要。**

---

## Phase 1 — 重大セキュリティ・信頼性対応(リリース後2週間)

- **目的**: 決済まわりの「無検知滞留」をゼロにする
- **期待効果**: 返金漏れ・資金滞留の自動検知と回復
- **リスク**: 低(既存状態遷移には触れず、外側にジョブを追加)
- **工数**: 3〜5人日
- **優先順位**: 高

### 作業

- [x] **(H-3)** `paid_generation_failed` 滞留の自動再試行(返金リトライキュー)+ 滞留アラート(2026-06-14)— `src/lib/refundSweep.ts`(`runRefundSweep`)+ 日次cron `GET /api/cron/refund-sweep`(`vercel.json`, 03:00 UTC, `CRON_SECRET` で fail-closed)。未解決時 `[ALERT][refund_sweep_unresolved]`。`src/lib/refund.ts` に `retryRefundForFailedPayment` を追加。テスト: refund/refund-sweep/cron-route 計15件追加(全543件パス)。**残: `[ALERT]` 行のログドレイン/Sentry アラートルール設定(インフラ)。**
- [x] **(H-3)** `stripePaymentIntent` 欠落時の手動返金フローを runbook + 管理スクリプト化(2026-06-14)— `scripts/list-stuck-refunds.mjs`(読み取り専用、手動対象を可視化)+ `docs/operations/refund-recovery-runbook.md`(手動返金手順・アラート対応表)。
- [ ] リストア演習を1回実施し記録(`docs/operations/database-backup-restore-runbook.md` の実効性検証)
- [x] **(M-3)** 起動時チェック + 実行時 [ALERT] を実装(2026-06-11)

---

## Phase 2 — 運用安定化(30日)

- **目的**: 「払ったのに消えた/見えない」をなくす
- **期待効果**: 最大の事業リスク(H-1)の解消。サポートコスト削減
- **リスク**: 中(認可フローの追加。既存 HMAC パターンの流用で抑制)
- **工数**: 5〜8人日
- **優先順位**: 高(H-1 は最 ROI 項目)

### 作業

- [x] **(H-1)** メールマジックリンク再クレームを実装(2026-06-11)。本番有効化には EMAIL_DRIVER 設定が必要
- [x] Stripe ダッシュボード照合の週次ジョブ(Payment 状態 vs Stripe 実態の突合)(2026-06-14)— `src/lib/stripeReconcile.ts`(`runStripeReconciliation`)+ 週次cron `GET /api/cron/stripe-reconcile`(`vercel.json`, 月曜04:00 UTC, `CRON_SECRET` 保護)。Stripe全額返金済みでDB未反映→`refunded`へ自己修復、DB=refundedだがStripe未返金→`[ALERT][stripe_reconcile_mismatch]`(手動レビュー)。cron認証は `src/lib/cronAuth.ts` に共通化。テスト11件追加(全554件パス)。runbook に照合節を追記。**残: `[ALERT]` 行のアラートルール設定(インフラ)。**
- [ ] **(M-8)** Gemini 課金アラート(GCP側)+ 稼働監視(コード側の日次クォータガードは 2026-06-11 実装済み)

---

## Phase 3 — アーキテクチャ改善(90日)

- **目的**: 生成パイプラインを「300秒一発勝負」から脱却させる
- **期待効果**: ページ上限の解除(客単価上限の回復)、失敗時の返金以外の回復手段
- **リスク**: 中〜高(中核フローの変更。既存テスト457件を回帰網として活用)
- **工数**: 8〜12人日
- **優先順位**: 中

### 作業

- [ ] **(H-2 恒久対応)** 生成パイプラインのジョブ化: ページ単位で再開可能な生成。`after()` + watchdog 依存からの脱却
- [x] **(M-5)** 絵本本文の公開前モデレーションを実装(2026-06-11、fail-closed)
- [x] **(M-6)** Shelf 所有者トークン + 管理 API を実装(2026-06-11。管理 UI は未着手)

---

## Phase 4 — 技術的負債解消(継続)

- **目的**: 防御の深掘りとドキュメント整合
- **期待効果**: XSS 最終防壁の強化、開発者(と AI)の誤前提防止
- **リスク**: 低
- **工数**: 3〜5人日
- **優先順位**: 中〜低

### 作業

- [x] **(M-4)** nonce ベース CSP の仕組みを実装(2026-06-14)、本番デフォルトを `enforce` に切替(2026-07-05)— `CSP_MODE` で3段階(`off`/`report-only`/`enforce`、未設定時は本番相当環境なら `enforce` がデフォルト)。`src/lib/csp.ts`(テスト)+ `src/middleware.ts`(リクエスト毎 nonce, edge安全, `NODE_ENV`/`VERCEL_ENV` で本番判定)+ `next.config.mjs`(同じデフォルトロジックを複製、enforce時に静的CSP除外で二重定義回避)。Next.js 16 ProxyはNode.js固定かつ現行OpenNext Cloudflareで未対応のためEdge middlewareを継続。dev実機で report-only/enforce 両モードのヘッダと Next による script nonce 付与(11個一致)を確認。**残: デプロイ後に Stripe Checkout / Three.js / Web Speech 周りで violation が出ていないか監視。ロールバックは `CSP_MODE=off` を明示設定。詳細は docs/security/csp-nonce-migration-plan.md。**
- [x] **(L-1)** CLAUDE.md 同期済み(2026-06-11)
- [~] Playwright E2E: 決済 → 生成 → 共有のクリティカルパス — **共有 + 生成tailパス完了(2026-06-14)**。Playwright 導入(`playwright.config.ts`, `npm run test:e2e`)。
  - `e2e/share.spec.ts`: 匿名公開共有の閲覧/エラー導線を①APIモック(DB不要・常時green)②シードDB(`npm run qa:book-data`、未到達時skip)の2層で担保。
  - `e2e/generation.spec.ts`: 生成完了の tail(owner cookie → `/generate` が `/book` へリダイレクト・描画 / cookie 無しは 404 で所有権ゲート)を DB-backed で担保。funnel(interview/style/plan)と generate/book は全て Prisma 直読みの server component のため client モック不可 → DB-backed のみ。
  - 検証: モック2件pass・DB4件skip(このマシンは Docker 未起動で local Supabase 到達不可)。CI でDBシード時に full green 想定。
  - **残: 実 Stripe Checkout 投入ステップ(Stripe test mode 認証情報 + Checkout hosted page。CI 環境変数が必要)。**
- [x] レガシー `imagePath`(`public/books/` 配下)残存資産の棚卸しと削除(SEC-007 残課題)(2026-06-14)
  - **棚卸しツール**: `scripts/audit-legacy-image-assets.mjs`(`npm run audit:legacy-images`)。DB Page を gated/legacy_ungated/none に分類し、`public/books/` ファイルを live Page 参照と突合して orphan を検出。読み取り専用既定、`--apply` は **DB確認済み orphan のみ**削除(参照中ファイル・DB行は不可侵、DB不通時は拒否)。
  - **重要所見(本番リスク評価)**: `public/books/` は `.gitignore` 済み・**git 追跡0件 → 本番に一切デプロイされない**。さらに gated 画像ルートは `imageStorageKey` が canonical(`books/<id>/pages/<id>.png`)でないと 404 を返す(`route.ts:46`)。よって legacy_ungated レコードは **本番では静的ファイル不在で 404(画像欠け)になるだけで情報漏えいは発生しない**。ungated 露出は **ローカル開発環境のみ**。
  - **ローカル実測(2026-06-14)**: `public/books/` に 297 ファイル / 261 MiB。DB 未起動(Docker 不在)のため orphan 判定・削除はDB起動時に実施(`npm run audit:legacy-images --apply`)。
  - **DBレコードの恒久対応**: legacy_ungated は該当 book の再生成で canonical storageKey に移行(スクリプトが一覧出力)。
- [x] **(L-3)** 改名 + share:view レート制限を実装(2026-06-11)

---

## Phase 5 — 長期最適化

- **目的**: スケールとコンプライアンスの先回り
- **工数**: 適宜
- **優先順位**: 低

### 作業

- [x] **(M-2)** 保持ポリシー + 墨消しスクリプトを実装(2026-06-11。cron 自動化は任意)
- [x] **(M-7)** supabase ドライバを本番標準として文書化(2026-06-11。CDN 戦略は任意)
- [ ] 多言語展開の本格化(`/en` ページ既存)
- [x] **(L-2)** 許容と判断(wontfix、2026-06-11。findings 参照)

---

## リファクタリング安全順序の原則

1. 設定 / UI(Phase 0)→ 運用ジョブ追加(Phase 1-2、既存コード非破壊)→ 生成パイプライン(Phase 3)→ CSP / 負債(Phase 4)
2. **`processPayment.ts` / `refund.ts` / `staleGeneration.ts` の状態遷移には最後まで手を入れない。** アトミッククレームのセマンティクスは正しく実装されており、テスト457件が回帰網として機能している。
3. 各フェーズ完了時に `npm run typecheck` + `npx vitest run` の全パスを確認すること。
