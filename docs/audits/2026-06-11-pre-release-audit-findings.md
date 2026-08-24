# 監査指摘事項一覧(2026-06-11 包括監査)

親ドキュメント: [包括監査報告書](2026-06-11-pre-release-comprehensive-audit.md)

Severity 定義: Critical = リリース停止 / High = リリース前必須または直後2週間以内 / Medium = 30〜90日 / Low = 任意。

ステータス凡例: `open` / `in-progress` / `done` / `wontfix`

> **2026-06-11 改修記録**: 本ドキュメントの指摘は同日中に一括改修を実施した(全67テストファイル506件パス・typecheck/本番ビルド成功を確認)。各指摘の Status と対応内容を更新済み。

---

## High

### H-1: 購入絵本のアクセスが Cookie のみ(復旧手段なし)

- **Severity**: High(事業 / UX / 法務)
- **Status**: done(2026-06-11)— メールマジックリンク再クレームを実装: `src/lib/bookRecovery.ts`(署名トークン30分TTL)+ `src/lib/email.ts`(console/resend ドライバ)+ `POST/GET /api/books/recover` + `/recover` ページ + library からの導線。本番は `EMAIL_DRIVER` 設定まで 503。
- **根拠**: `src/lib/bookOwnership.ts` — 所有権は HMAC 署名 Cookie(180日)のみ。アカウント・メール復旧フローが存在しない。決済時に email は取得済み(`Payment.email`)なのに未活用。
- **影響**: Cookie 消去・端末変更・ブラウザ変更で最大 ¥12,380 の有償商品が恒久消失。返金請求・特商法クレームの温床。
- **修正難易度**: 中
- **推奨対応**: Stripe session email へのマジックリンクによる再クレームフローを追加。`Payment.email` と `ownerClaimToken` の既存設計が土台に使える。

### H-2: カスタムプラン(最大40ページ)の生成タイムアウト → 自動返金の疑い

- **Severity**: High(信頼性 / 売上)※**推測を含む — 要実測**
- **Status**: done(2026-06-11)— ①まず `maxPages` を 40→20 に引き下げ。②同日、Vercel Pro 確認後に `maxDuration` を 300→600s、`GEMINI_IMAGE_CONCURRENCY=4` を前提に **maxPages=30(最大 ¥9,380)** へ拡大。30p 見積り 250〜300s ≪ 600s、watchdog 12分(720s)> maxDuration を維持。verify ポーリング上限も 300→600/10分 に追従。LP/legal(ja/en)表記更新済み。**残タスク: 本番で 30p を1回実測して所要時間を記録すること。**40p 復活は生成ジョブ化(Phase 3)とセット。
- **根拠**:
  - `src/lib/geminiImage.ts:12-15` — 画像1枚あたり timeout 90秒 × 最大3試行、並列度デフォルト3
  - 生成はアンカーページ直列 + 残り39ページを13チャンク直列処理
  - `src/app/api/webhooks/stripe/route.ts` / `checkout/verify/route.ts` — `maxDuration = 300`
  - `src/lib/staleGeneration.ts` — 12分で watchdog が失敗判定し**自動返金**
- **影響**: 40ページ生成はテキスト生成込みで 300 秒を超過する蓋然性が高い。`after()` がプラットフォームに kill され、watchdog が返金 → 高額プランほど失敗し売上にならない。
- **修正難易度**: 低(上限引き下げ)〜 中(ジョブ分割)
- **推奨対応**: リリース前に 40p を実測。超過するなら `CUSTOM_PLAN_CONFIG.maxPages` を実測安全値(例: 20)へ一時引き下げ。恒久対応はページ単位で再開可能なジョブ化(Phase 3)。

### H-3: アラート配線の不在(返金失敗が誰にも届かない)

- **Severity**: High(運用)
- **Status**: done(2026-06-11、コード側)— `refund.ts` を強化: ①`stripePaymentIntent` null 時に `[ALERT][refund_unavailable]`、②返金APIを最大3回リトライ、③最終失敗時に `[ALERT][refund_failed]`(`paid_generation_failed` のまま日次掃き出し対象)。残タスク: ログドレイン/Sentry の外部配線と `[ALERT]` 行のアラートルール設定(インフラ作業)。
- **根拠**:
  - `src/lib/paymentIntegrity.ts` — `[ALERT][payment_integrity_mismatch]` は `console.error` のみ
  - `src/lib/refund.ts:32-37` — Stripe 返金 API 失敗は catch してログのみ。リトライなし。status は `paid_generation_failed` のまま滞留
  - `refund.ts:22` — `stripePaymentIntent` が null の場合、**返金自体が発生しない**ままマークだけされる
  - リポジトリに Sentry 等のエラートラッキング・ログドレイン設定が存在しない
- **影響**: 「金は取ったが本も返金もない」状態が無検知で滞留する。
- **修正難易度**: 低
- **推奨対応**: Sentry 導入 + ログドレイン + `[ALERT]` / `[REFUND]` 行のアラートルール。`paid_generation_failed` 滞留の日次チェックを runbook 化。

### H-4: 共有の非公開化UIが未実装なのにプライバシーポリシーは「いつでも非公開にできる」と記載

- **Severity**: High(法務 / UX)
- **Status**: done(2026-06-11)— `ShareDialog.tsx` に公開/非公開トグルを実装(PATCH 使用)。非公開リンク存在時の POST は再公開として既存リンクを再利用(重複作成防止)。`/book/[bookId]` はリンクの isPublic 状態をダイアログへ受け渡すよう変更。
- **根拠**:
  - `src/app/legal/privacy/page.tsx` — 「共有URLに有効期限はありませんが、絵本本体の削除や**共有設定のオフ**によりいつでも非公開にできます」
  - `PATCH /api/books/[bookId]/share` は実装・テスト済みだが、`src/components/ShareDialog.tsx` に isPublic を操作する UI が存在しない
  - `SHARE_EXPIRY_DAYS = 36500`(constants.ts)により共有は実質無期限化済み — 撤回手段の重要性が上がっている
- **影響**: 表示と実態の不一致 = 景品表示法 / プライバシー表明違反リスク。
- **修正難易度**: 低(API完成済み・UIのみ)
- **推奨対応**: リリース前に ShareDialog へ公開/非公開トグルを実装。

---

## Medium

### M-1: 本棚参加者の絵本が完成時に自動で公開される(同意の明示が未確認)

- **Severity**: Medium(プライバシー / 倫理)
- **Status**: done(2026-06-11)— `ShelfJoinForm` に公開範囲の明示(本棚URL保持者全員に公開・完成後の非公開化手順)と同意チェックボックスを追加。同意なしでは参加ボタンが無効。
- **根拠**: `src/lib/processPayment.ts` — `finalizeGeneratedBook` が shelf 紐付き絵本の完成時に `ensurePublicShareLink` で公開 ShareLink(実質無期限)を自動生成。人生の回顧録という機微コンテンツが、本棚閲覧者(shareUuid 保持者全員)へ自動公開される。
- **影響**: join / 決済画面に「完成後に本棚へ公開される」明示がなければ同意なき公開。※join 画面の文言は未確認。
- **推奨対応**: join / 決済画面に公開範囲を明示しチェックボックスで同意取得。本棚掲載をオプトイン化。

### M-2: PII(Payment.email 等)に保持期限なし

- **Severity**: Medium(プライバシー)
- **Status**: done(2026-06-11)— 保持ポリシー策定(決済行は保持、email は3年で墨消し)+ `scripts/redact-old-payment-emails.mjs`(dry-run デフォルト/`--apply`)を追加。`docs/operations/data-deletion-runbook.md` に月次運用と即時墨消し手順を追記。注: 墨消し後は H-1 のメール復元が使えなくなる点を runbook に明記。
- **根拠**: `prisma/schema.prisma` — `Payment.email` は無期限保持。絵本削除時も Payment 行(email)は残存(optional relation のため bookId が SetNull になるのみ)。削除はメール手動対応(`docs/operations/data-deletion-runbook.md` は存在)。
- **推奨対応**: 保持ポリシー策定(例: 決済記録は法定期間、それ以外は削除リクエストで即時)。email のカラム分離 or ハッシュ化を検討。

### M-3: 非Vercel環境で rate limit の clientKey が全員 "unknown" に縮退

- **Severity**: Medium(セキュリティ / 可用性)
- **Status**: done(2026-06-11)— ①`assertProductionRuntimeConfig()` に trusted client key source チェックを追加(未設定なら本番起動を fail-closed)、②実行時に "unknown" へ縮退した場合は `[ALERT][rate_limit_unknown_client]`(プロセスごと1回)。`.env.example` に `RATELIMIT_TRUSTED_PROXY` を追記。
- **根拠**: `src/lib/rateLimit.ts:306-308` — 信頼できるプロキシヘッダが解決できないと全クライアントが `"unknown"` キーを共有。コメント 5回/10分 等が**全ユーザー共有バケット**になり、攻撃者1人で全員をロックアウト可能。Vercel では `VERCEL=1` 自動検出で問題なし。
- **推奨対応**: 本番起動時チェックに「trusted proxy header 解決可否」を追加し、unknown に縮退する構成なら fail loudly。

### M-4: CSP が script-src 'unsafe-inline'

- **Severity**: Medium(セキュリティ)
- **Status**: done(コード実装 2026-06-14)— `src/lib/csp.ts`・`src/middleware.ts`・`next.config.mjs` に nonce CSP を実装済み(`CSP_MODE` 環境変数で off/report-only/enforce の3段階)。Next.js 16 ProxyはNode.js固定かつ現行OpenNext Cloudflareで未対応のためEdge middlewareを継続。dev 環境での実機検証完了(Next.js bootstrap script 11個すべて nonce 付与確認)。**残タスク(運用): 本番環境で `CSP_MODE=report-only` を設定し1〜2週間違反を収集 → ゼロ確認後 `CSP_MODE=enforce` に切替(詳細: `docs/security/csp-nonce-migration-plan.md`)。**
- **根拠**: `next.config.mjs` — 本番でも `script-src 'self' 'unsafe-inline'`。ユーザー/AI 生成テキストを描画するアプリとして XSS 最終防壁が弱い。
- **推奨対応**: nonce ベース CSP へ移行(Next.js の nonce 対応を利用)。

### M-5: 絵本本文にモデレーションがない

- **Severity**: Medium(倫理 / ブランド)
- **Status**: done(2026-06-11)— `moderateBookContent`(回顧録向け基準: 重いテーマは許可、攻撃/晒し/露骨な表現は拒否)を追加し、`finalizeGeneratedBook` の本棚公開直前に fail-closed で実施。ブロック時は本棚非掲載のまま本人には届く(`[ALERT][book_moderation_blocked]` / `[ALERT][book_moderation_failed]`)。再生成時も isLatest 切替は維持しつつ公開のみスキップ。
- **根拠**: モデレーションはコメントのみ(`moderateShareComment`、fail-closed 503 は良設計)。インタビュー回答を細工すれば不適切な絵本を生成でき、M-1 の自動公開で本棚に露出する。
- **推奨対応**: 絵本生成後・公開前に同方式のモデレーションを1回挟む。

### M-6: Shelf に所有者・管理権限の概念がない

- **Severity**: Medium(運用)
- **Status**: done(API 2026-06-11 / UI 2026-06-25)— `Shelf.ownerTokenSalt` 追加(migration `20260611000000_shelf_owner_token_salt`)+ `src/lib/shelfOwnership.ts`(HMAC Cookie、`shelf:` プレフィックスでドメイン分離)。作成時に owner Cookie 発行。管理API: `PATCH /api/shelves/[shelfId]`(改名・joinToken ローテーション)、`DELETE /api/shelves/[shelfId]`(削除)、`DELETE /api/shelves/[shelfId]/books/[bookId]`(1冊除去)。2026-06-25: 管理UI実装完了 — `isShelfOwner()`(Server Component 対応)+ `ShelfManagePanel`(編集・joinToken ローテーション)+ `ShelfDeleteButton`(削除確認)+ `ShelfBookGrid` 除名ボタン追加。`/shelf/[shareUuid]` で所有者判定し管理セクションを条件表示。全573テスト通過。
- **根拠**: `prisma/schema.prisma` の Shelf モデルに owner トークンなし。作成者でも本棚削除・本の除去・改名・joinToken 失効が不可(DB 直叩きのみ)。
- **推奨対応**: 既存の HMAC 所有権パターンを流用し Shelf owner トークン + 管理 API を追加。

### M-7: 画像配信が毎回 Next 関数経由(remote/local ドライバ)

- **Severity**: Medium(パフォーマンス / コスト)
- **Status**: done(2026-06-11)— `docs/operations/production-readiness.md` で `BOOK_STORAGE_DRIVER=supabase` を本番標準として明記(署名URL 302 で関数ストリーミングを回避)。`remote` 利用時のコストも記載。
- **根拠**: `src/app/api/books/[bookId]/pages/[pageId]/image/route.ts` — アクセス制御上 CDN キャッシュ不可。supabase ドライバのみ署名URL 302 で回避可能。
- **推奨対応**: supabase ドライバを本番標準に。`Cache-Control: private, max-age=300` は妥当。

### M-8: Gemini の SPOF・コスト無制限

- **Severity**: Medium(運用 / コスト)
- **Status**: done(2026-08-11 更新)— `src/lib/geminiQuota.ts` で全 Gemini 呼び出しに日次上限を適用。Cloudflare staging/production は正の `GEMINI_DAILY_CALL_LIMIT` を必須とし、D1 の単一 UPSERT で全 Worker isolate 共通の上限を原子的に消費する。D1 検査失敗は fail-closed。非 Cloudflare のローカル互換経路だけが従来の Redis/メモリ動作を維持する。残タスク: Google Cloud 側の課金アラート設定(インフラ作業)。
- **根拠**: インタビュー1ターンごと + コメント1件ごとに Gemini 呼び出し。予算上限・サーキットブレーカーなし。API キー1本。本番はフォールバック無効(これ自体は正しい設計)。
- **推奨対応**: 課金アラート + 日次クォータ監視。障害時の静的縮退文言。

---

## Low

### L-1: ドキュメント乖離

- **Status**: done(2026-06-11)— CLAUDE.md を更新(PostgreSQL / migrate コマンド / SHARE_EXPIRY_DAYS=36500 / カスタム13–20p / 共有トグル実装済みの反映)。
- **根拠**: ルートの `CLAUDE.md` は「SQLite」「共有30日期限」と記載。実態は PostgreSQL / `SHARE_EXPIRY_DAYS = 36500`(実質無期限)。
- **推奨対応**: CLAUDE.md 更新。

### L-2: いいねの visitorId がクライアント生成値

- **Status**: wontfix(2026-06-11)— 推奨対応のうち「許容」を採用。理由: 影響はエンゲージメント指標の信頼性のみ(認可・課金に不使用)、IP レート制限(60/10分)で水増しに上限があり、署名 Cookie 化は ITP 環境での Cookie 消失と同型の問題を抱えるため費用対効果が低い。指標を意思決定に使う段階になれば再検討。
- **根拠**: `src/lib/bookEngagement.ts` — visitorId は HMAC 化されるが値自体はクライアント任意。IP レート制限(60/10分)内で水増し可能。実害はエンゲージメント指標の信頼性低下のみ。
- **推奨対応**: 許容 or 署名付き visitor Cookie 化。

### L-3: 軽微な技術的負債

- **Status**: done(2026-06-11)— `resetShelfCreationRateLimit()` を `resetRateLimitStateForTests()` に改名(全呼び出し箇所更新)。`GET /api/share/[uuid]` に `share:view` レート制限(300/10分)を追加。
- **根拠**: `rateLimit.ts` の `resetShelfCreationRateLimit()` が全スコープをクリアする命名不一致。`GET /api/share/[uuid]` にレート制限なし(UUID 推測不能のため実害小)。
- **推奨対応**: 改名 + 必要なら制限追加。

---

## 確認済みで問題なしの領域(再掲)

- SQL Injection: 全面 Prisma、生 SQL なし
- Path Traversal: `storageKey.ts` の `assertSafePathSegment` + 全ルートで CUID/UUID 検証
- SSRF: fetch 先はすべて環境変数由来(Upstash / Storage / Stripe SDK)
- CSRF: `assertSameOriginRequest`(全 mutation)+ SameSite=Lax + httpOnly
- 二重決済: 部分ユニークインデックス(`20260610000000_payment_pending_unique`)+ 409 応答 + 孤児セッション expire
- 二重返金 / 競合: `updateMany` アトミッククレーム(processPayment / refund / staleGeneration / persistBookGenerationStatus)
- シークレット: ハードコードなし。本番でプレースホルダ検出 + 32文字最低長を強制
- 型・ログ規律: 本体コード `any` 0件、`console.log` 0件
- テスト: 60ファイル 457件 全パス(2026-06-11 時点)
