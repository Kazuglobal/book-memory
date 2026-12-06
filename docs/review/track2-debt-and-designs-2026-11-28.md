# Track 2 実行記録・設計承認案: 持ち越し負債解消と設計案（2026-11-28）

ブランチ: `chore/track2-debt-cleanup`（`main` `fcdeb53` 起点）

## Track 2 キュー状態

| ID | 優先度 | 内容 | 状態 |
|---|---|---|---|
| **ISS-05** | P1 | `docs/security/accepted-risks.md` の `AR-001`（2026-11-11 期限超過）再評価・期限更新（`2027-02-28`） | **完了** |
| **ISS-06** | P2 | `SUX-07`: `checkout/verify` の `ownerClaimToken` 応答欠損時の自己復帰（`book.createdAt + 6h` 窓＋機会的クリア＋日次 cron 掃除） | **完了（実装・独立レビュー 3 ラウンド済み）** |
| **ISS-07** | P2 | `RR3-05`（3 状態 `Payment.refundReviewStatus`＋additive マイグレーション `0005`）＋ `RR-06`（10 分周期 `generation-watchdog`＋`refundSweep` での pending シート回収） | **完了（実装・実 SQLite/D1 検証・独立レビュー 3 ラウンド済み）** |
| **ISS-08** | P2/P3 | `UX-15`（LP 3D 16px CLS 解消・WebGL 喪失フォールバック・`MemoryFlowScene` CSS Grid 化）／`UX-16`（参照ゼロ公開アセット 55 件・約 40MB 削除）／`AR-P3`（世代トークン付き `useSubmitLock` 共通化）／`seo.test.ts` 高負荷耐性改善／`npm audit` 修正可能依存更新（`vitest@4.1.12`・`happy-dom@21.0.4`・`@opennextjs/cloudflare@1.20.19`） | **完了** |

---

## 1. ISS-06（`SUX-07`）設計案 — 決済完了時の所有権受け渡し耐障害化

### 現状の不具合（`src/app/api/checkout/verify/route.ts:149-192`）
- 初回 `GET /api/checkout/verify?session_id=...` が `Set-Cookie: ehon_owner_<bookId>` を返す直前に、DB の `Payment.ownerClaimToken` を `null` へ更新する（L186-190）。
- そのため、レスポンスがクライアントに届く前に回線切断・タブ閉じが起きると、同じブラウザが `ehon_checkout_claim_<sessionId>` クッキー（またはインタビュー所有者クッキー）を保持したまま再訪しても `ownerClaimToken === null` で弾かれ、`bookId` が返らず復元メール頼みになる。

### 提案設計（スキーマ変更なし・既存セキュリティ境界を維持）
1. **DB 側の即時 `null` 化をやめ、`book.createdAt + 6h` の時間制限付きクレーム窓で失効させる**:
   - **起算点は `book.createdAt`** とする（`payment.createdAt` は使わない）。理由: Stripe Checkout Session は最大 24 時間有効で、UX-01 の決済再開（`pendingCheckout.ts:189-204`・`checkout/route.ts:93-97`）は最大 23h55m 後に新しい 6 時間クレームクッキーを発行するが `Payment.createdAt` は更新されないため、`payment.createdAt + 6h` にすると正規の再決済初回 verify まで拒否してしまう。`Book` は決済完了時に原子的に作成されるため、`buildPaidResponse`（`verify/route.ts:131-134`）の `select` に `createdAt: true` を足すだけでスキーマ変更なしに正確な 6 時間窓（`CHECKOUT_CLAIM_TTL_MS = 6 * 60 * 60 * 1000`）を設定できる。
   - 正常にレスポンスを受信したブラウザでは従来どおり `Set-Cookie` で `ehon_checkout_claim_<sessionId>` を `maxAge: 0` で消去し、`ehon_owner_<bookId>` を発行するため、以後のアクセスは L144 の `assertCanEditBook` を通る。
   - レスポンスが通信途中で欠損した場合、ブラウザには `ehon_checkout_claim_<sessionId>`（`HttpOnly; SameSite=Lax; Secure`）が残っているため、`book.createdAt + 6h` 以内の再試行で `ehon_owner_<bookId>` を確実に受け取れる。
2. **既存リソース所有者（`hasExistingOwnerClaim`）の救済と一貫した期限・Cookie クリア**:
   - ソースのインタビュー／再生成元本の所有者クッキーを持つブラウザも、同一の `book.createdAt + 6h` 窓内に限り所有権クッキーを再発行可能にし、発行時は `clearCheckoutClaimCookie` も一貫して送出する。
3. **平文トークンの滞留防止（opportunistic cleanup＋日次 sweep）**:
   - L144 の `assertCanEditBook` が成功した時点で、ブラウザ側が `ehon_owner_<bookId>` を永続化できたことが確定するため、この経路で `Payment.ownerClaimToken = null` を機会的に消去する。
   - さらに日次 cron（`redact-emails` または `refund-sweep`）で `ownerClaimToken IS NOT NULL` かつ期限超過（`book.createdAt < now - 6h` または `bookId IS NULL AND payment.createdAt < now - 25h`）の行を `ownerClaimToken = null` へ掃除し、D1 内に平文ベアラートークンが無期限に残らないようにする。
4. **脅威評価**:
   - `session_id` 単体の漏洩（URL/Referer/ログ）では引き続き `unauthorizedResponse()`（`bookId` 伏せ字）のまま。
   - クレームには `HttpOnly` 署名/ランダムトークンクッキーまたは既存所有者クッキーが必須で、`book.createdAt + 6h` 経過後はサーバー側でも拒否される。
5. **回帰テスト計画**:
   - 応答欠損シミュレーション（初回 `GET /api/checkout/verify` 後に `ehon_owner_*` を持たず `ehon_checkout_claim_*` のみで 2 回目を送る）→ `book.createdAt + 6h` 以内なら 200＋`bookId`＋`Set-Cookie`、6 時間超過なら `bookId` なし。
   - UX-01 再開決済シミュレーション（`payment.createdAt` が 7 時間前、`book.createdAt` が 1 分前）→ 初回 verify が正常に 200＋`bookId`＋`Set-Cookie` を返す。
   - `assertCanEditBook` 成功後の再訪 → `ownerClaimToken` が `null` にクリアされる（既存 `checkout-verify-route.test.ts` のアサーションも新仕様に合わせて更新）。
   - 無関係なブラウザ（`session_id` のみ）→ 従来どおり `bookId` なし。

---

## 2. ISS-07（`RR3-05` / `RR-06`）設計案 — 返金審査の永続化と pending シート決済回収

### 2-A. `RR3-05`: 返金審査状態の `Payment` 側保持（DB スキーマ変更あり）
- **現状**: `refundSweep.ts:106-111` と `scripts/list-stuck-refunds.mjs` は `Payment.status = "paid"` かつ `Book` 結合（`status IN ('partial','failed')`）で審査待ちを拾う。所有者が部分完成本を削除すると結合から消え、`[ALERT][partial_refund_review_book_deleted]` ログしか残らない。
- **提案マイグレーション（additive・3 状態 enum で手動却下時の無限アラートも防止）**:
  - `migrations/0005_payment_refund_review.sql`:
    ```sql
    ALTER TABLE "Payment" ADD COLUMN "refundReviewStatus" TEXT NOT NULL DEFAULT 'none';
    CREATE INDEX "Payment_refundReviewStatus_status_idx" ON "Payment"("refundReviewStatus", "status");
    ```
  - `prisma/schema.prisma` `Payment` モデルに `refundReviewStatus String @default("none")`（値: `"none" | "required" | "resolved"`）を追加。
  - **3 状態にする理由**: boolean だと、部分完成本が残ったまま手動審査で「返金不要（`status = "paid"` のまま）」と判断した際にフラグを `false` へ戻しても、`Book` 結合フォールバックが永久にヒットして毎日 `[ALERT][refund_sweep_unresolved]` が鳴り続ける。`"resolved"` を明示することで、手動審査完了済みの行を `Book` 結合フォールバックから確実に除外できる。
- **書き込み・クリア箇所（TOCTOU／クラッシュ隙間も閉鎖）**:
  - **`"required"` への設定**:
    1. `processPayment.ts` / `partialRefundPolicy.ts`: `refundPartialBook` で自動返金を保留した際（`!isPartialRefundWithinLimit`）に `refundReviewStatus = "required"` を設定（`refundReviewStatus: "none"` 条件付き）。
    2. `refundSweep.ts:68`: 取りこぼした部分完成本の返金保留判定時にも `refundReviewStatus: "none"` 条件付きで `"required"` を設定。
    3. `DELETE /api/books/[bookId]`（`src/app/api/books/[bookId]/route.ts:206-221`）: `book.status === "partial"` かつ `heldPayment.status === "paid"` の場合、**`book.delete` より前に** `refundReviewStatus = "required"`（`where: { id: heldPayment.id, status: "paid", refundReviewStatus: "none" }`）を書き込む。これにより、`processPayment.ts:359-380` で `Book.status = "partial"` が確定してから `refundPartialBook`（L385）に到達する前のクラッシュ／即時削除レースでも取りこぼさない。
  - **`"resolved"` へのクリア**:
    1. `src/lib/refund.ts` の全 3 箇所の `status: "refunded"` 更新（L71・L165・L188/197）。
    2. `src/lib/stripeReconcile.ts:95-98`（Stripe 側で手動返金済みを検知して `status: "refunded"` へ自己修復する際）。
    3. `docs/operations/refund-recovery-runbook.md:45-54` の手動審査完了 SQL 手順（返金実施・返金却下の両ケースで `refundReviewStatus = 'resolved'` へ更新）。
- **読み取り箇所**:
  - `refundSweep.ts:54-59` の `unrefundedPartial` スキャンにも `refundReviewStatus: { not: "resolved" }` を追加する（3 日以内の手動却下後に `[ALERT][partial_refund_review]` 再送や 30 日窓経過による自動シート返却が起きるのを防ぐため）。
  - `refundSweep.ts` の `manualRequired` カウントおよび `scripts/list-stuck-refunds.mjs` を
    `OR: [{ refundReviewStatus: "required", status: "paid" }, { status: "paid", refundReviewStatus: { not: "resolved" }, book: { is: { status: { in: ["partial", "failed"] }, ... } } }]`
    へ拡張。
- **運用**: 本番適用は additive のため無停止で先行 `wrangler d1 migrations apply` 可能。

### 2-B. `RR-06`: UNIQUE 以外で失敗した `pending` シート決済の回収 sweep（スキーマ変更なし）
- **現状**: `claimShelfPackSeatAndCreatePayment`（D1 トリガー `Payment_claim_shelf_pack_seat` でシート＋1 と `Payment(status='pending', shelfPackId!=null, amountYen=0)` を同時作成）の後、本生成開始前に異常終了すると、枠を消費したまま `status='pending'`・`bookId=null` で放置される。この状態は `Payment_interviewId_pending_initial_key` により、参加者の再引き換え（`redeem/route.ts:255-269` → 400）もカード決済（`pendingCheckout.ts:173` → `busy`）もブロックする。
- **D1 トリガー制約の確認（`migrations/0001_cloudflare_d1_baseline.sql:289-302`）**:
  - `Payment_return_shelf_pack_seat` トリガーは `OLD.status = 'paid_generation_failed' AND NEW.status = 'refunded' AND NEW.shelfPackId IS NOT NULL AND NEW.amountYen = 0` の遷移でのみ `ShelfPack.seatsUsed - 1` を自動実行する。
- **提案設計（既存トリガー＆統一返金経路を活用・スキーマ変更不要）**:
  1. **対象抽出＋防御的先取り**:
     - `shelfPackId IS NOT NULL AND amountYen = 0 AND status = 'pending' AND bookId IS NULL AND createdAt < now - 15 min` をスキャン。
     - 各行を条件付き `updateMany` で `pending → paid_generation_failed` へ遷移させる。**`where` には `{ id, status: "pending", bookId: null, shelfPackId: { not: null }, amountYen: 0 }` を必須指定**し、Stripe の通常 pending 決済が誤って遷移しないことを二重に保証する。
  2. **D1 / 非 D1 統一のシート返却**:
     - 先取りに成功した行に対して既存の **`retryRefundForFailedPayment(payment.id)`**（`src/lib/refund.ts:110-145`、`failPaymentPreparation` と同一経路）を呼ぶ。（※`handleGenerationFailure` は `status: "paid"` 前提のため不可。）D1 では `paid_generation_failed → refunded` により `Payment_return_shelf_pack_seat` トリガーが発火し、非 D1 ではトランザクションで原子的にシートが返却される。
  3. **実行スケジュールとアラート連携**:
     - 参加者のロックアウト時間を最大 24 時間（日次 `refund-sweep` のみ）から **約 15〜25 分**へ短縮するため、10 分間隔の **`generation-watchdog`**（`*/10 * * * *`、`custom-worker.ts:16`）で実行する。
     - 併せて日次 **`refundSweep.ts`** でも `stuck` スキャンの**前**に同一スイープを実行し（失敗時は `stillFailed` に合算）、返却失敗が `[ALERT][refund_sweep_unresolved]` へ確実に上がるようにする。
  4. **補助修正**:
     - `scripts/list-stuck-refunds.mjs:46-55` の `select` に `shelfPackId: true` を追加し、L60-63 で `paid_generation_failed` かつ `shelfPackId != null && amountYen === 0` の行が `manual` ではなく `autoRetry` に分類されるよう併せて修正する。
  - **承認ポイント**: `RR-06` はスキーマ変更不要のため、`RR3-05`（マイグレーション伴う）と同時実装するか、`RR-06` のみ先行 PR として切り出すかを選択可能。

---

## 3. ISS-08 実施内容

### 3-A. `UX-15`（LP 3D 16px CLS・WebGL コンテキスト喪失・`MemoryFlowScene` 320px）
- **16px CLS 根因修正**: `Shelf3DExperience.tsx` のルート要素が `demo` モードでも `flex flex-col gap-4` を持っていたため、高さ 0px の `sr-only` 一覧との間に **16px の flex gap** が挿入され、`LandingShelf3D` の予約高さ（`min-h-[400px]` / `440px`）をちょうど 16px 押し広げていた。`demo ? "flex flex-col" : "flex flex-col gap-4"` へ修正。
- **WebGL コンテキスト喪失フォールバック**: `ShelfCanvas.tsx` が `gl.domElement` に `webglcontextlost` リスナーを登録（`useEffect` でコールバック ref 同期・アンマウント時に確実に解除）し、`Shelf3DExperience`（`setWebgl(false)`＋`onContextLost?.()`）→ `LandingShelf3D` の `handleError` へ通知して CSS 本棚／カード一覧へ安全に戻るよう配線。
- **`MemoryFlowScene` 320px 英語切れ根因修正**: `memory-flow.css` の `.memory-flow` を `display: grid`、`.memory-flow__moment` / `.memory-flow__still` を `position: absolute; inset: 0` からインフローの `grid-area: 1 / 1; min-width: 0` へ変更し、`<=600px` の `height: auto; min-height: 280px` および `<=420px` の `min-height: 296px; border-radius: 28px`（図版 `148x118px`・文字 `16px / line-height: 1.55`）で 320px 英語キャプションや 200% 文字拡大でも縦切れせず自然に伸長するよう修正。
- **テスト**: `lp-reduced-motion.test.tsx`・`ux15-layout-and-motion.test.ts`・`lp-landing-shelf3d.test.tsx`・`shelf3d-canvas-context-loss.test.tsx`・`shelf3d-experience.test.tsx`（demo/非 demo 両方のコンテキスト喪失フォールバック動作検証）で検証。

### 3-B. `AR-P3`（二重送信防止＋bfcache 解除の共通化）
- 共通フック `src/hooks/useSubmitLock.ts`（同期 ref ガード＋単調増加世代トークンによる stale `release(token)` 防止＋`pageshow(persisted=true)` bfcache 解除）を新設し、6 コンポーネント（`PlanSelector`・`RegenerateCheckoutCard`・`ShelfJoinForm`・`RecoverConfirmForm`・`ShelfPackPanel`・`PackRedeemCard`）へ統一適用。

### 3-C. `UX-16`（未参照公開アセット約 40MB の削除）
- `public/` 全 123 ファイルをリポジトリ全体のテキスト資産（`src/`・`e2e/`・`scripts/`・`docs/`・`public/`）に対しフルパス・ファイル名の両方で照合し、参照ゼロかつシステム設定ファイル（`public/_headers`）でない **55 画像ファイル（計 39.98 MB）** を `git rm` で削除:
  - `public/lp/captures/*`（13 ファイル、20.68 MB）
  - `public/lp/generated/*` の未使用 37 ファイル（13.94 MB。※使用中の `cover-turning-point-v6.png`・`reunion-party-wide.png` は保持）
  - `public/generated/generation-open-book-transparent.png`（2.37 MB）
  - `public/lp/hero-reunion-bookshelf.png`（2.04 MB）
  - `public/lp/booklp-reference.png`（1.60 MB）
  - `public/textures/realistic-cover-cloth.png`（1.05 MB）
  - `public/lp/reunion-party-hero-crop.png`（153.8 KB）

### 3-D. `seo.test.ts` 高負荷耐性
- `beforeAll` で `PUBLIC_PAGES` の全ページモジュールを 1 度だけ安全にプリロードするよう改善（`PAGE_MODULES[path]` 欠落時はガードして専用テストへ委譲、テストのアサーションは一切弱めず）。

### 3-E. `npm audit` 残件（2026-11-29 承認・実施済み）
- `vitest@4.1.12`（`@vitest/mocker` 含む）・`happy-dom@21.0.4`・`@opennextjs/cloudflare@1.20.19`（`glob@14.0.6`・`minimatch@11.0.9` 含む）へ更新（npm 11 の optional peerDep 循環による Arborist バグ回避のため `--legacy-peer-deps` でロックファイル再計算＆反映）。
- `npm audit --omit=optional` は **9 件（moderate 5 / high 4）→ 3 件（high 3）** へ減少。残る 3 件は `prisma@6.19.3` 開発 CLI 内部の `effect <= 3.22.0` → `@prisma/config` 連鎖のみ（本番ランタイム非稼働、`--force` は `prisma@6.12.0` への破壊的ダウングレードになるため適用対象外）。
- `happy-dom@21.0.4` の Web Animations 仕様準拠化で顕在化した `BookDetailSheet.tsx` の `animation.cancel()` 時 `AbortError` 未処理拒否（全 28 件）も、`.finished?.catch(...)`（`AbortError` 以外再スロー）で修正。

## 検証結果
- `git diff --check`: 0 件（問題なし）
- `node scripts/check-private-assets.mjs`: `OK no private images in public assets`
- `prisma generate` & `npm run typecheck`（`tsc --noEmit`）: **0 エラー**
- 全 Vitest スイート（`vitest@4.1.12`・`happy-dom@21.0.4`、`--maxWorkers=3`）: **199/200 ファイル・1,674/1,676 テスト成功**（残る 2 件は Windows サンドボックスでの `fs.symlink` 権限による環境起因 `EPERM` のみ：`cloudflare-migration-scripts.test.ts` L73・L194）、さらに `BookDetailSheet`・`refundSweep` 修正後の対象 9 スイートで **138/138 成功・未処理エラー 0 件**。
- 実 SQLite（`node:sqlite`）＋ `@prisma/adapter-d1`（Prisma 6.19.3）検証: `migrations/0005_payment_refund_review.sql`、`emailRetention.ts` の `updateMany` リレーションフィルタ、`Payment_claim_shelf_pack_seat` / `Payment_return_shelf_pack_seat` トリガー（正常系・`RAISE(ABORT)` ロールバック）、`refundSweep.ts` のインメモリ `Set` フィルタ（D1 バインド変数 3 個固定・`P2029` 根絶）を実機検証。
- 独立敵対的レビュー:
  - Track 2 前半（`ISS-05`・`ISS-08`・設計案）: 2 ラウンド実施 → **READY TO COMMIT（CONFIRMED 0 件）**。
  - Track 2 後半（`ISS-06`・`ISS-07`・`BookDetailSheet`）: 新規コンテキストで 3 ラウンド実施 → **PASS（CONFIRMED 0 件・PLAUSIBLE 0 件・NIT 0 件）**。

## PR #38 Codex レビュー対応（2026-11-29〜2026-12-02 追記）
- **[P2] 引き換えトークンのハッシュ検証値化と受領確認による即時失効**: `Payment.ownerClaimToken` に `sha256:` 検証値のみ保存し（`hashCheckoutClaimToken` / `matchesCheckoutClaimToken`）、通常フローの `CheckoutSuccessClient` から `POST /api/checkout/verify`（同一オリジン＋所有者 Cookie 検証）で即時失効＋引き換え Cookie 削除を実施（`/api/books/[bookId]/status` も機会的バックストップとして失効）。UX-01 `resume` も新規トークンへローテーションして D1 に生値を残さない。
- **[P2] 遅延 Stripe Webhook 保護**: `emailRetention.ts` の未連携トークン掃除対象を終端ステータス（`failed` / `refunded` / `paid_generation_failed` / `paid_integrity_mismatch`）および削除済み `paid`（6 時間経過）に限定し、Stripe 最大 3 日間再送され得る `pending` 行を除外。
- **[P2] 部分返金 claim の `refundReviewStatus = 'none'` 原子強制**: `handleGenerationFailure` に `requireUnreviewed: true` を導入して `processPayment.ts` / `refundSweep.ts` から指定し、手動否認（`resolved`）との競合による意図しない自動返金・カウント計上を防止。
- **[P3] 絵本削除と `refundReviewStatus = 'required'` 更新の同一トランザクション化**: 初回 `deleteBookAssets` の成功後に D1 `deleteBookWithAssetDeletionOutbox`（`db.batch`）または `prisma.$transaction` で審査状態更新・絵本行削除・R2 削除予約アウトボックス登録を同一トランザクションで原子実行。
- **[P2 追補] 既存平文トークンの切替前移行スクリプト**: `scripts/migrate-legacy-claim-tokens.mjs`（`npm run db:migrate-claim-tokens:staging` / `:production`）を追加し、有効な未処理・期限内決済の既存平文 `Payment.ownerClaimToken` を楽観的 CAS（`WHERE id = ? AND ownerClaimToken = ?`）で `sha256:` 検証値へハッシュ化、期限切れ・終端行は `NULL` 化して残件 0 を確認可能にした（デプロイ直前＋直後の 2 回冪等実行でロールアウト中も取りこぼしなし）。
- **[P2 追補] 受領確認 POST の待機上限設定**: `CheckoutSuccessClient.tsx` の確認 POST に `CLAIM_ACK_TIMEOUT_MS = 1500ms` の上限（`keepalive: true` を維持したまま `Promise.race`）を設け、応答遅延・停止時でも `/generate/[bookId]` 遷移および遷移先 `/status` の失効処理が止まらないように修正。
- **[P3・運用 追補] 返金否認手順の条件付き更新と結果確認**: `docs/operations/refund-recovery-runbook.md` に `WHERE "id" = '<paymentId>' AND "status" = 'paid'` の SQL と、更新 0 件時は否認未成立として Stripe / まとめ払い状態を確認する手順を明記。
- **[回帰修正]**: `checkout-locale-metadata.test.ts`・`checkout-product-data-locale.test.ts`・`checkout-route-duplicate-payment.test.ts` の `@/lib/bookOwnership` モックへ `vi.importActual` を適用し、全 9 件の失敗を解消。
