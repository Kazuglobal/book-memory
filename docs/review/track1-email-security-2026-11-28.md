# Track 1 実行記録: 本番メール Cloudflare 移行・cf-email-notifier セキュリティ強化・回帰点検（2026-11-28）

## 契約と方針

- ユーザー確定方針: 本番メール送信は **Cloudflare Email Service (`EMAIL_DRIVER=cloudflare`)** に統一。
- ブランチ構成:
  - `fix/owner-photo-whole`（`ef2200a`）は未マージのまま汚染せず分離維持。
  - `omoide-ehon/` のメール関連変更は `main`（`fcdeb53`）起点の新ブランチ `feat/cloudflare-email-service` 上に実装。
- 停止条件の遵守: `git push`・PR 作成・デプロイ・`privacyContent.tsx` の確定反映（ISS-03）はユーザー承認待ち。

## Track 1 キュー結果

| ID | 優先度 | 対象 | 内容 | 状態 |
|---|---|---|---|---|
| **ISS-01** | P0 | `omoide-ehon/` | ブランチ分離、`EMAIL_DRIVER=cloudflare` 本番統一、`cloudflare-release-readiness.mjs` の `cloudflare`/`resend` 両対応と `EMAIL` バインディング検査、`parseCloudflareEmailAddress`（表示名付き `EMAIL_FROM` 対応＋制御文字・複数アドレス偽装拒否）、`open-next-worker.d.ts` の公式 `SendEmail` 型採用、テスト内の個人アドレス・別案件ドメイン除去 | **完了** |
| **ISS-02** | P0 | `cf-email-notifier/` | `GET /` の個人情報・構成非露出、全 POST の fail-closed 化（未設定時 503）、定数時間 Bearer 認証、`POST /notify/contact` の Bearer 認証・厳格バリデーション・ワイルドカード CORS 廃止、GitHub/Stripe 署名検証の raw バイト検証・タイムスタンプ鮮度・`v1` 上限・重複 `t=` 拒否、トップレベル例外捕捉、`checkSite` レスポンスボディ解放、自動テスト 9 本追加 | **完了** |
| **ISS-03** | P1 | `omoide-ehon/` | 持ち主の写真アップロード・全件 Gemini 画像審査・削除挙動に関するプライバシーポリシー追記（日英、`privacyContent.tsx` ＋スナップショット更新） | **完了（ユーザー承認後に反映）** |
| **ISS-04** | P1 | `omoide-ehon/` | 11/14 以降の機能群を含む `typecheck`・`check-private-assets`・全 Vitest 回帰確認 | **完了（サンドボックス `symlink` 2 件除く 1,660/1,662 通過）** |

## 独立敵対的レビュー（正しさ・セキュリティ・回帰）と対応

### 1 回目レビュー指摘と修正

#### `omoide-ehon/`
- **[CONFIRMED #1]** `process.env.EMAIL_DRIVER=""` / `EMAIL_FROM=""` が `??` で Cloudflare 環境変数を覆い隠す → `trim() ||` フォールバックへ修正＋テスト追加。
- **[CONFIRMED #2]** `parseCloudflareEmailAddress` が `Alice <a@evil.com>, Bob <b@example.com>` や NUL/制御文字・`,`/`;` を通過させる → `/[\x00-\x1f\x7f]/` 拒否、`<>` 禁止、厳格なメールアドレス正規表現、`subject` 制御文字検査を追加＋テスト追加。
- **[CONFIRMED #3]** `missingRemoteSecrets` / `requiredSecretNames` が不正 `emailDriver` でフェイルオープンし `EMAIL_FROM` 検査を落とす → `missingRemoteSecrets` は未知ドライバで例外送出、`validateReleaseConfig` も本番時はフェイルクローズ化＋テスト追加。
- **[CONFIRMED #4]** 本番 `EMAIL` バインディングの `allowed_destination_addresses: []` / `destination_address: ""` が通過 → `!== undefined` で一律拒否＋テスト追加。
- **[CONFIRMED #5]** `sendViaResend` が `EmailMessage.html` / `replyTo` を黙って破棄 → `html` / `reply_to` を転送するよう統一。
- **[PLAUSIBLE #6/#7/#8 + NIT]** `EMAIL_FROM` 構文検証を `assertCloudflareRuntimeConfig` / `assertProductionRuntimeConfig` に追加、`isEmailConfigured()` でドライバ前提条件（バインディング・有効な `EMAIL_FROM` 等）を確認、`wrangler.jsonc` の local/staging から不要な無制限 `send_email` バインディングを撤去（最小権限）、`getEmailBinding()` で `typeof send === "function"` を確認。

#### `cf-email-notifier/`
- **[CONFIRMED #1]** `fetch()` / `scheduled()` の未捕捉例外による生 500 と `{"toString": null}` による `TypeError` → トップレベル `try/catch`（サニタイズ済み JSON 500＋セキュリティヘッダ）とプリミティブ安全な `asPrimitiveText` へ修正＋テスト追加。
- **[CONFIRMED #2]** `/notify/contact` と `sanitizeSingleLine` の制御文字・メール/表示名検証不足 → `/[\x00-\x1f\x7f]/` 拒否、`replyTo.name` の `<>` 拒否、厳格 `EMAIL_RE` へ修正＋テスト追加。
- **[CONFIRMED #3]** `checkSite` が `fetch()` レスポンスボディを消費/解放せず Workers 接続スロットを圧迫 → `await res.body?.cancel().catch(() => {})` を追加。
- **[PLAUSIBLE #4/#5 + NIT]** Stripe 署名ヘッダ長上限（2KB）・重複 `t=` 拒否・`v1` 最大 5 件制限、GitHub (512KiB) / Stripe (256KiB) / API (64KiB) の用途別ボディ上限、HMAC の raw `Uint8Array` 検証、`TextDecoder("utf-8", { fatal: true, ignoreBOM: false })`、空ボディ 400 拒否、`401` の `WWW-Authenticate: Bearer` 付与。

### 2 回目再レビュー結果
- **CONFIRMED 0 件・回帰 0 件**（全 8 件の CONFIRMED 指摘および PLAUSIBLE 修正の妥当性を独立サブエージェントが確認済み）。
- 残った軽微な NIT（`NAMED_EMAIL_RE` の重複量指定子 `\s*`）も `^([^<>]*)<...>$` へ簡素化して解消済み。
- 非ブロッキング運用メモ: 本番切替前に `omoidana.com` の Cloudflare Email Sending オンボーディング（`npx wrangler email sending list`）を手動確認すること。

---

## ISS-03 プライバシーポリシー追記文案（承認待ち・未反映）

対象: `omoide-ehon/src/app/legal/privacy/privacyContent.tsx`（反映時は `src/__tests__/legal-support-pages.test.ts` のスナップショット 2 件も更新）。

### 日本語（`PrivacyJa`）追記案
- **「1. 取得する情報」末尾に追記**:
  > また、絵本の作成者がページの挿絵や表紙を差し替えるためにアップロードした写真データ（位置情報等の付帯メタデータはブラウザおよびサーバー側で除去したうえで保存します）を取得します。
- **「3. 生成AIへの入力」第 2 文に追記**:
  > また、共有ページに投稿されたコメントおよび作成者がアップロードした写真は、公開・非公開の設定を問わず、利用ルール違反の有無を確認する審査のために同APIに送信されます。
- **「4. 保存と削除」に追記**:
  > アップロードされた写真は、作成者が「AIの絵にもどす」操作を行ったとき、別の写真へ差し替えたとき、または絵本本体を削除したときに削除されます。

### 英語（`PrivacyEn`）追記案
- **冒頭段落に追記**:
  > ...and photos you choose to upload to replace a book's cover or page illustrations (ancillary metadata such as location data is stripped before storage)...
- **「AI processing」に追記**:
  > Photos uploaded by book owners are also sent to Google Gemini for automated safety moderation before being stored, regardless of whether the book is currently shared publicly.
- **「Retention and cookies」に追記**:
  > Uploaded photos are deleted when you revert to the AI illustration, replace them with another photo, or delete the book.

---

## 検証結果（実行コマンドと実出力要約）

1. **`cf-email-notifier/`**
   - `npm run typecheck` (`tsc -p tsconfig.json`): **0 エラー**
   - `npm test` (`vitest run --config vitest.config.mjs`): **1 file / 9 tests passed**
2. **`omoide-ehon/`（ブランチ `feat/cloudflare-email-service`）**
   - `node scripts/check-private-assets.mjs`: **OK**
   - `npm run typecheck` (`tsc --noEmit`): **0 エラー**
   - `node scripts/check-cloudflare-release-readiness.mjs --tier staging --local-only`: **OK**
   - `node scripts/check-cloudflare-release-readiness.mjs --tier production --local-only --domain https://omoidana.com`: **OK**
   - 関連 8 スイート（`email-cloudflare`, `email-console-redaction`, `cloudflare-runtime-config`, `cloudflare-release-readiness`, `appConfig`, `book-recovery`, `book-recovery-busy`, `book-recovery-email`）: **8 files / 90 tests passed**
   - 全 Vitest（修正前 1 回目実行、`--maxWorkers=2`）: **195/196 files・1,660/1,662 tests passed**（残り 2 件は `cloudflare-migration-scripts.test.ts` が Windows サンドボックス内で `%TEMP%` に `symlink(..., "junction")` を作ろうとして `EPERM` になった環境制約のみ）
   - `git diff --check`: 異常なし
   - `src/`・`scripts/` 内の個人アドレス・他案件ドメイン検索: **0 件**

## 残件・次の確認事項
- **本番デプロイ前（Cloudflare Email Service 固有）**:
  1. 対象 Cloudflare アカウントで **Workers Paid** プランが有効であること（Free プランでは Verified Destination Addresses 以外への送信が `E_RECIPIENT_PLAN_RESTRICTED` で拒否されるため）。
  2. `EMAIL_FROM` に一致する送信ドメイン（`omoidana.com`）が Cloudflare Email Sending にオンボード済み（SPF/DKIM/DMARC 検証済み、`npx wrangler email sending list`）であること。
  3. Cloudflare アカウントの Verified Destination Addresses に**未登録の外部宛先**へ本番/プレビュー Worker から復旧メールを実送信して到達することを確認し、`docs/operations/external-release-evidence.md` の `## Production Email Delivery (Cloudflare Email Service)` を `Status: verified` へ更新すること（未検証のままでは認証付き本番 preflight がフェイルクローズで停止する）。
- **PR #37 Codex レビュー対応（2026-11-29〜2026-12-02 追記）**:
  - **[P2] R2 削除予約の原子的アウトボックス化とプライバシーポリシー整合**: `migrations/0006_pending_asset_deletion.sql`・`PendingAssetDeletion` モデル・`src/lib/pendingAssetDeletion.ts`・`src/lib/pendingAssetDeletionAtomic.ts` を追加。写真差し替え／AI 復元／409 競合（`bookImageReplacement.ts`）および絵本削除（`DELETE /api/books/[bookId]`）において、DB 参照解除／`Book` 削除と `PendingAssetDeletion` への削除予約登録を同一の D1 バッチ／Prisma `$transaction` 内で原子的に確定し、即時 R2 削除成功時のみ予約行を消去するアウトボックス方式へ移行（Worker 停止や一時障害でも R2 孤立が発生せず 10 分毎の `generation-watchdog` cron で必ず回収）。日英プライバシーポリシーも実態に合わせて更新済み。
  - **[P2・本番切替ゲート] 未検証外部宛先への復旧メール実達確認を `deploy:production` 必須条件化**: `package.json` の `deploy:production` 先頭に `scripts/check-cloudflare-release-readiness.mjs --tier production --domain https://omoidana.com` を組込み、`docs/operations/external-release-evidence.md` に Workers Paid・送信ドメインオンボーディング・切替対象 Worker（`upload:production` プレビュー版等）から未検証外部宛先への復旧メール到達証跡（`Status: verified`）が記録されるまで本番デプロイをフェイルクローズで遮断。
- **実機・E2E・本番リリース項目**: iPhone 実機・実 R2/実 Gemini 確認、`fix/owner-photo-whole`（マージ済み）、Track 2（PR #38）・Track 3（ISS-09）の反映。
