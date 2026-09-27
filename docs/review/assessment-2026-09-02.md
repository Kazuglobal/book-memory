# リリース前レビュー診断報告（セキュリティ・導線） — おもいでえほん

- 実施日: 2026-09-02
- 対象: `omoide-ehon/`（Next.js App Router + Prisma(D1) + Stripe + Gemini、Cloudflare Workers / D1 / R2 / Queues 構成）。ブランチ `codex/harden-preview-shelf-pack`、HEAD `2adb2d7`
- スコープ: ユーザー指示により **セキュリティ & プライバシー** と **導線（ユーザーフロー）** に限定。コード品質は検証ゲート（型・テスト・ビルド・依存監査）のみ
- 前回診断: [2026-07-07 assessment.md](./assessment.md)（Vercel + Postgres 時代）。各所見の追跡は §過去所見の追跡
- 手法: 4系統の並列静的調査（API 認可 / データ層・インフラ / 導線 / プライバシー・法務）+ 型チェック・全 Vitest・本番ビルド・npm audit。High 以上と採否に効く指摘はリードが file:line を再検証。`.env*` / `.dev.vars` は一切未読
- **結論（先出し）: 条件付き Go。Critical なし。High は「有料本が生成中のまま取り残されても自動で失敗・返金にならない」1件のみで、小さな cron 追加で塞げる。** 認可・IDOR・決済整合・ストレージ隔離は3調査とリード検証が一致して「阻害級の欠陥なし」

## 検証ゲート（実行結果）

| ゲート | 結果 |
|---|---|
| `tsc --noEmit` | エラー 0 |
| `vitest run` | 127 ファイル / 1049 テスト 全緑 |
| `next build` | 成功 |
| `npm audit --omit=dev` | high 3件、すべて `prisma` CLI → `@prisma/config` → `deepmerge-ts`（ビルド時ツールの推移依存。Worker バンドルには載らない。修正は prisma のメジャー変更を伴うため見送り可） |

## ブロッカー候補サマリ

| # | Severity | 軸 | 問題 | リード検証 |
|---|---|---|---|---|
| I-3 | High | 決済 | **（敵対的レビューで追加）** キュー待ち中は `Book.updatedAt` が動かず、混雑時に正常な本が 12 分ルールで誤って失敗・返金される。I-1 の修正前提 | 済 |
| I-1 | High | 決済 | 有料本が `generating` のまま取り残されると、ユーザーが `/generate` を再訪しない限り誰も失敗判定・返金しない。DLQ にも消費者なし | 済 |
| — | Medium | 決済 | 生成中の再投入判定が 30 秒。チャンク 1 回（画像 3 枚）でこれを超えるため、成功ページのポーリングが重複ジョブを量産する | 済 |
| — | Medium | 認可 | `/api/internal/book-generation` が公開ホストから到達でき、`CRON_SECRET` 1 本で「任意 paymentId の返金発火」まで可能 | 済 |

## 軸1 — セキュリティ & プライバシー

### [High] I-1: 取り残された有料本の自動回収がない（CONFIRMED）
- Evidence: `failStaleGenerationIfNeeded` の呼び出し元は `src/app/api/books/[bookId]/status/route.ts:55`（ユーザーのポーリング）のみ。`src/lib/refundSweep.ts:36` は `paid_generation_failed` だけを走査。`custom-worker.ts:119-139` で 5 回失敗後の forceFailure 呼び出し自体が失敗すると DLQ 行きだが、`wrangler.jsonc` の DLQ に consumer はない
- Risk: 決済確定・本なし・返金なしの状態が永続する。確率は低いが金銭事故
- Fix: refund-sweep cron に「`Book.status=generating` かつ `updatedAt < now-12min` かつ `Payment.status=paid`」の走査を追加し `failStaleGenerationIfNeeded` を呼ぶ。任意で DLQ consumer から `markBookGenerationFailed`

### [Medium] I-2: 30 秒ハートビートによる重複生成チェーン（CONFIRMED）
- Evidence: `src/app/api/checkout/verify/route.ts:214-216` と `src/lib/processPayment.ts:878-879` が `updatedAt` 30 秒超で再投入。`updatedAt` の更新は各配信冒頭の `prisma.book.update({title})`（`processPayment.ts:251`）だけで、画像ごとには更新されない。成功ページは 2 秒間隔でポーリング（`CheckoutSuccessClient.tsx:63`）
- Risk: 金銭は安全（完了ページはスキップ、`markBookGenerationFailed` は `status=generating` の本しか失敗にしない `processPayment.ts:157-160`）。ただし重複チェーンの最終チャンクが finalize ガードで失敗 → 5 回リトライ + `[ALERT]` 連発、`max_concurrency: 1` のため他の顧客の生成が遅延。初回配信が二重なら Gemini テキスト生成も二重課金
- Fix: 再投入閾値を `STALE_GENERATION_TIMEOUT_MS`（12 分）に揃える、または各チャンク配信で `updatedAt` を更新する

### [Medium] A-1: 内部生成ルートが公開到達可能かつ CRON_SECRET 共用（CONFIRMED）
- Evidence: `custom-worker.ts:25-36` は全リクエストを OpenNext に素通し。`src/app/api/internal/book-generation/route.ts:19` は `isCronAuthorized`（CRON_SECRET）のみ。`forceFailure:true, attempts>=5` で `markBookGenerationFailed` → Stripe 返金（route.ts:33-41）
- Risk: CRON_SECRET 漏えい時に、CUID を知る paymentId/bookId を返金させられる。公開からの総当たりは 32 文字以上・定数時間比較で非現実的
- Fix: `fetch()` で `/api/internal/*` を 404 にし、queue consumer だけが付ける内部ヘッダで判定。可能なら専用 `QUEUE_BRIDGE_SECRET` に分離

### [Medium] P-1: メール保持期限の削除ジョブが D1 本番で実行不能（CONFIRMED）
- Evidence: `scripts/redact-old-payment-emails.mjs:18,45` は `new PrismaClient()` を `DATABASE_URL`（`prisma/schema.prisma:2` provider sqlite）に対して生成。D1 には届かない。cron は `custom-worker.ts:12-13` の refund-sweep / stripe-reconcile のみ
- Risk: runbook が約束する 3 年保持を履行できず、`Payment.email` / `ShelfPack.email` が無期限蓄積
- Fix: `CRON_SECRET` ゲートの `/api/cron/redact-emails` を追加し 3 つ目の cron トリガーに載せる（既存の D1 バインド `prisma` を使う）。Node スクリプトは廃止

### [Medium] P-2: 表紙プレビュー画像（本人似顔絵になりうる）が削除されず、ポリシー未記載（CONFIRMED）
- Evidence: `deleteInterviewPreviewImage` の呼び出しは `interviews/[interviewId]/preview/route.ts:176,181`（失敗分岐）のみ。生成成功・本削除（`books/[bookId]/route.ts`）・棚削除で呼ばれない。`privacyContent.tsx` §1 にプレビュー画像の記載なし
- Fix: 本の完成時と本/棚削除時に削除。ポリシー §1/§4 と EN に 1 文追加

### [Medium] P-3: データ削除 runbook が旧スタックの記述（CONFIRMED）
- Evidence: `docs/operations/data-deletion-runbook.md:13-22` は `public/books` / HTTP リモートドライバ / 「共有リンクは期限付き」（実際は 36500 日）。D1・R2・`previewStorageKey`・RecoveryToken への言及なし
- Fix: `wrangler d1 execute` と R2 プレフィックス削除の手順に書き換え

### [Medium] P-4: ステージングが復旧マジックリンクをログに残す（CONFIRMED）
- Evidence: `wrangler.jsonc:104` `EMAIL_DRIVER: console`、`src/lib/email.ts:76` が本文全体を console 出力、observability 100% サンプリング。本番は resend 強制で問題なし
- Risk: 本番エクスポートをステージングに取り込む運用（docs 記載）と組み合わさると実メールのリンクがログに残る
- Fix: console ドライバでリンクを伏せる、またはステージングも resend + サンドボックスドメイン

### [Low]
- A-2: `shelves/join/[joinToken]` にレート制限なし（前回 A-2 継続）。`checkShareViewRateLimit` を流用
- A-3: `shelves/engagement/route.ts:24-31,93` のラベルが改行・制御文字を除去せずログ出力（ログ偽装）
- A-4: `.gitignore` が `.dev.vars` を無視しない（`git check-ignore` exit 1）。現状ファイルは未作成・未追跡。`.dev.vars*` を追加
- A-5: 所有権 HMAC の秘密鍵ローテーション非対応（`ownershipSigning.ts:10-36`）。回すと全 cookie 失効
- A-6: `stripe.refunds.create` に冪等キーなし（`refund.ts:220`）。タイムアウト後の再試行が「返金済み」で false になり `paid_generation_failed` に永久滞留（二重返金はしない）
- A-7: 決済整合チェックが通貨未検証（前回 P-2 継続、全価格 JPY のため悪用不可）
- A-8: `ShareLink_bookId_public_key` 部分ユニーク index（D1 のみ）と `INSERT OR IGNORE` の組合せで、非公開リンクを PATCH で公開に戻す経路が 500 になりうる（PLAUSIBLE）
- A-9: `--env` なしの既定 wrangler 設定がステージングのキュー名を共有。`npm run deploy` 誤打で二重 consumer
- A-10: `/qa/shelf-3d` が本番ビルドに含まれ、`notFound()` ゲートなし（`book-viewer` にはある）。固定ダミーデータのみ・noindex 済みだが、本番で不要
- PR-3: 共有ページのコメントを棚オーナーが削除できない（前回継続。API は POST のみ）
- PR-4: 外国第三者提供（米国 Google）の APPI 開示が薄い（前回継続、法務判断）
- PR-6: ポリシーに保持期間・Cookie（機能性のみ）の記載なし。同意バナーは不要（解析スクリプト 0）

### 問題なしを確認した領域（3調査 + リード検証の一致）
- Workers 上でも `NODE_ENV=production` が `next build` でインライン化され、`/api/dev/simulate-payment` は DCE で本番バンドルから消失。cron / rate limit / same-origin / cookie Secure の fail-closed が全て有効
- `assertCloudflareRuntimeConfig` が fetch / scheduled / queue の各入口で実行（不備なら 503）。本番は resend・live Stripe key・CSP enforce・`cf-connecting-ip` 信頼を強制
- 全 34 ルート: mutation は same-origin 必須（bearer ゲート 3 本と署名検証済み webhook を除く）、パス ID は CUID/UUID 検証後に DB アクセス、所有リソースの GET は HMAC cookie 再検証、`ownerTokenSalt` 非公開
- IDOR: pack 購入は棚オーナー、redeem は interview オーナー + shelfId 一致 + paid パック + webhook 金額照合。verify は素の session_id 保持者に bookId を返さない
- Queue consumer は生成前に Payment=paid / bookId 一致 / Book=generating を再検証。重複配信は no-op。完成済みの本は失敗・返金に落ちない
- Stripe webhook: 署名 → paid 必須 → `updateMany` 冪等 claim → 金額・plan・pageCount・style・type 照合、不一致は自動返金せず手動行き
- D1 マイグレーションは Prisma スキーマと列単位で一致。二重決済・isLatest 一意・席消費/返却トリガーの部分ユニーク index が SQLite 構文で存在
- R2: キーは `assertSafePathSegment` 経由のみ、公開 URL は一切生成せず、cover / page 画像は認可付きルートで同一オリジン配信。バケット公開設定はライブ確認事項
- ログは id ベース、Stripe metadata は id と plan のみ。秘密鍵はコード・docs・wrangler.jsonc に不在、git 追跡は `.env.example` のみ
- AI 送信の開示が入力接点 3 箇所（join / interview / コメント）に ja・en とも存在。ポリシーに email・コメント・いいね hash・モデレーション送信を記載済み。特商法ページは env 由来で fail-closed、ja/en とも価格・支払・引渡・返品を記載

## 軸2 — 導線（ユーザーフロー）

| フロー | 判定 | 根拠 |
|---|---|---|
| A. LP → /shelf/new → /shelf/[uuid] → 招待 URL / LINE | OK | 全 CTA が `/shelf/new`、作成後に join URL + QR |
| B. join → interview → style → plan → Stripe → success → generate → book → library | OK | 各遷移先が存在、未完了インタビューは差し戻し、locale は cookie で維持 |
| C. 幹事まとめ払い | RISKY | 購入後 `?pack=success` を誰も読まない（`pack/route.ts:90`、読み手 0） |
| D. 再生成 | RISKY | 失敗時 `/generate/[newId]` にリロードとサポートしかなく、旧本・ライブラリへ戻れない（`GenerationProgress.tsx:141-151`）|
| E. 共有ページ（いいね・コメント・通報・前後ナビ） | OK / RISKY | 機能は健在。棚へ戻るリンクなし（トップのみ） |
| F. 公開 3D 本棚 + フォールバック + アクセシブル一覧 | OK | WebGL 判定 → grid、常時 a11y 一覧、e2e あり |
| G. 復旧（メールリンク）/ 所有者 404 | OK | 303 → `/library?recovered=N`、バナー表示 |
| H. 失敗経路 | RISKY | Gemini 日次上限 `GeminiQuotaExceededError` を捕捉する箇所がゼロ（`geminiQuota.ts:126` 以外に出現なし）→ インタビュー中は汎用 500 |
| I. 法務ページ ja/en | OK | フッター + PlanSelector から到達。ただし再生成カード・パックパネルに特商法リンクなし、`/terms` は未作成 |

### 導線の所見
- [Medium] F-1: パック購入後の確認表示なし（CONFIRMED）。webhook 遅延時に幹事が二重購入しうる。棚ページで `pack` パラメータを読み、verify と同様にポーリング
- [Medium] F-2: Gemini 日次上限が汎用エラーになる（CONFIRMED）。turns / preview ルートで捕捉して 503 + 「本日の上限に達しました」。生成前（plan-select）で残量確認し、返金経路を主導線にしない
- [Medium] F-3: 再生成失敗が行き止まり（CONFIRMED）。失敗表示に `/library` と元の本へのリンクを追加。「必要に応じて返金」の文言は自動返金の実態に合わせる
- [Low] F-4: 共有・本ページから棚へ戻れない。F-5: 回答期限 `answerDeadline` が表示のみで未強制（仕様確認）。F-6: LP「サンプルを見る」がページ内アンカー。F-7: `/checkout/cancel` は孤立（前回 U-3 継続）。F-8: 「利用規約」表記に対する `/terms` 不在（前回 U-6 継続）
- テストの空白: 棚作成 → join、決済前ファネル、パック購入/redeem、再生成、マジックリンク redeem に e2e なし（単体は各段階を網羅）

## 過去所見の追跡（2026-07-07 → 今回）

| 所見 | 状態 | 根拠 |
|---|---|---|
| PR-1 AI 送信開示 | Fixed | `shelfJoin.json:17` / `interview.json:6` / `shareEngagement.json:17`、ja・en |
| PR-2 ポリシーと収集実態 | Fixed（プレビュー画像を除く） | `privacyContent.tsx:12,20` |
| PR-3 コメント削除 | Open | POST のみ |
| PR-4 外国第三者提供 | Open | 法務判断 |
| PR-5 OG に作成者名・表紙 | Open（仕様） | noindex 済み |
| D-1 プレビュー画像削除 | Open（R2 へ移動、削除経路なし） | 本報告 P-2 |
| D-2 ShelfPack.email 削除対象 | Fixed（ただし P-1 で実行不能） | `redact-old-payment-emails.mjs:54,73` |
| D-3 メール保持 cron | Open・退行 | 本報告 P-1 |
| D-5 プレビュー TOCTOU | Fixed | `preview/route.ts:108-125` 原子 claim |
| A-1 share/shelf レート制限 | Fixed | `share/shelf/[uuid]/route.ts:26` |
| A-2 join token レート制限 | Open | 本報告 A-2 |
| A-3 / A-4 / P-1 / P-2 | Open（受容済み / Low） | 変更なし |
| P-3 ¥0 決済失敗時の席返却 | Fixed | D1 トリガー + 原子 claim |
| M-3 clientKey / M-4 CSP nonce / M-6 棚オーナー authz / SEC-007 画像ゲート | Fixed | `rateLimit.ts:349-370` / `middleware.ts:51-74` / `assertCanManageShelf` / `cover` `image` ルート |
| U-1 ソロ入口 / U-2 EN の壁 / M-1 join 同意 / H-1 復旧導線 / H-4 共有トグル | Fixed | 導線表 A・B・G・E |
| U-3 `/checkout/cancel` 孤立 / U-6 `/terms` 不在 | Open | F-7 / F-8 |
| U-4 QA ページ noindex | Partial | noindex 済みだが `/qa/shelf-3d` は本番ゲートなし（A-10） |

## ライブ環境でしか確認できない項目

- R2 バケット（production / staging）に公開アクセスや r2.dev ドメインが付いていないこと
- `*-book-generation-dlq` キューの実在と、監視・アラートの有無
- 本番シークレット 21 種が登録済みでプレースホルダでないこと（`scripts/check-cloudflare-release-readiness.mjs` の preflight を必ず通す）
- `wrangler d1 migrations list --remote` で両 DB のマイグレーション適用状態
- 本番のカスタムドメインルート（現状は意図的に未設定）
- Workers Logs の保持期間と閲覧権限（ステージングの P-4 と関連）
- Stripe の success / cancel リダイレクト往復、webhook 遅延と verify ポーリングの実挙動
- 実ブラウザ: 3D 本棚の描画と同一オリジン画像ストリーミング、モバイルの 3D 棚 / QR パネル、LINE / X の OG プレビュー、Web Speech ナレーション

## 敵対的レビューによる訂正（2026-09-02、コミット 981315b に対する反証レビュー後）

4視点の反証レビュー（検証フェーズはセッション上限で一部未完、以下はリードがソースで再検証した分のみ）で、本報告の記述に誤りと重要な見落としが見つかった。上記本文より本節が優先する。

### [High・新規] I-3: キュー待ち中は Book.updatedAt が更新されず、混雑時に正常な本が誤って失敗・返金される（CONFIRMED）
- Evidence: ハートビートは各配信冒頭の `prisma.book.update({title})`（`src/lib/processPayment.ts:251`）のみで、キューに並んでいる間は一切更新されない。`wrangler.jsonc` は `max_concurrency: 1` / `max_batch_size: 1` で完全直列。`src/lib/staleGeneration.ts:35-38` は `updatedAt` からの経過 12 分で `status=failed` にし `handleGenerationFailure`（返金）を呼ぶ。呼び出し元は `status/route.ts:55`（ユーザーの `/generate` ポーリング）
- Risk: 同窓会で複数人が同じ夜に生成すると、1 冊あたり複数配信がラウンドロビンで並ぶため、次のチャンク配信までの待ちが 12 分を超えうる。その間に当人が `/generate` を開いているだけで本が failed + 返金され、後から届いた本来の配信は `payment.status!=='paid'` で no-op（`processPayment.ts:399-402`）になる。**正常稼働中に「本なし・返金」が発生する**
- 本報告の I-1 で提案した「12 分超の generating を cron で走査して失敗・返金」は、この誤判定をユーザーのポーリング有無に関係なく全冊に広げる。**I-1 の Fix をそのまま実装してはならない**
- Fix: 取り残し判定を「配信中の停滞」と「キュー待ち」で分ける。具体的には (a) enqueue 時にも `updatedAt`（または専用の `lastQueuedAt`）を更新し、待ち行列の存在を経過時間に含めない、または (b) 判定基準を「最終配信終了から N 分」ではなく「最終 enqueue から、待ち行列長 × 配信上限時間 + 余裕」にする。その上で I-1 の cron スイープを載せる。I-1 は依然ブロッカーだが、I-3 の解決が前提

### I-2 の訂正（発生機序と Severity）
- 誤り: 「成功ページの 2 秒ポーリングが重複ジョブを量産」。実際は `CheckoutSuccessClient.tsx:45-52` が paid + bookId を受けた時点で遷移して停止するため、成功ページ 1 回の表示での再投入は最大 1 件
- 実際の発火経路: (a) キュー待ち。`max_concurrency: 1` のため他の本が前に並ぶと、着手前でも claim 時点から 30 秒経過し、成功ページ到達だけで確実に再投入される（I-3 と同根）。(b) **verify の再投入は所有権チェック（`buildPaidResponse`、`verify/route.ts:113-150`）より前の `payment.status==='paid'` 分岐（同 205-229）で実行される**ため、cookie を持たない素の `session_id` 保持者（Referer やログ経由の漏えい）がレート制限の範囲で GET を繰り返すだけで、生成中の本に重複チェーンを積める（無認証での増幅）
- 影響の縮小: 完了ページは `geminiImage.ts:254-259` でスキップされ、`max_concurrency: 1` の直列化により 2 本目の配信は `precomputedContent` を使うのでテキスト生成の二重課金は通常起きない。実コストは「重複チェーン最終チャンクの finalize 失敗 → 5 回リトライ + `[ALERT]`」と待ち行列の占有に限られる。Severity は Medium 据え置き（無認証の増幅経路があるため Low には下げない）
- Fix の訂正: 「閾値を `STALE_GENERATION_TIMEOUT_MS`（12 分）に揃える」は watchdog と同一閾値になり、復旧（再投入）と失敗・返金が同時刻に競合して結果が確定的でなくなるので不採用。正しくは (1) 再投入判定を所有権確認の後に移す、(2) 30 秒の重複コピー（`verify/route.ts:216` と `processPayment.ts:879`）をヘルパー化して watchdog より十分短い値にし、I-3 の enqueue 時ハートビートと組み合わせる

### A-1 の訂正（悪用範囲）
- `markBookGenerationFailed`（`processPayment.ts:146-190`）は `bookId` の本が `generating` である場合に `paymentId` の決済を `handleGenerationFailure`（`refund.ts:29-31`、paymentId のみで claim）へ渡し、**Payment.bookId と bookId の対応を検証しない**。よって CRON_SECRET 保持者は「現に生成中の任意の bookId」と「paid 状態の任意の paymentId」の組で、無関係な本を失敗させつつ別の決済を返金できる。完成済みの本や未決済の paymentId では返金は起きないので「任意 paymentId」は不正確だが、範囲は「paid の任意決済」であり Medium 据え置き。内部ルート側で `Payment.bookId === bookId` を検証すべき（`processBookGenerationQueueJob` の 401 行は検証するが、forceFailure 経路は素通り）

### 「問題なしを確認した領域」の訂正
- 「重複配信は no-op」は誤り。no-op になるのは Payment≠paid / bookId 不一致 / Book≠generating の場合だけで、`generating` 中の重複配信はチャンクを実行し次チャンクを enqueue する（I-2 の本体）。「完成・失敗済みの本への重複配信は no-op」に限定する
- 「same-origin の例外は bearer 3 本と webhook」は不完全。`src/app/api/books/route.ts:9-17` の POST も same-origin ガードを持たない（無条件 403 で mutation なし、実害なし）。例外は 5 本と記録する

### Go 条件の訂正
- Go 条件 1 の cron スイープを既存の refund-sweep（毎日 03:00）に相乗りさせると、取り残しの返金まで最長 24 時間かかり、その間 `/library` に「生成中」の本が残る。許容するか、`wrangler.jsonc` の `triggers.crons` と `custom-worker.ts` の `CRON_ROUTES` に短周期（例 15 分）の cron を追加するかを明記して実装する
- 30 秒判定は `verify/route.ts` と `processPayment.ts` に逐語コピーされており、`staleGeneration.ts` の定数とも別のマジックナンバー。修正時は両方を同時に直しヘルパー化する

## Go / No-Go

**条件付き Go（訂正後）。** 以下を満たせば Go:

1. **リリース前（ブロッカー）**: **I-3（キュー待ちの誤失敗）を先に直し、その上で** I-1（取り残し有料本の cron スイープ）を追加する。I-3 を直さずに I-1 の cron を入れると金銭事故が増える
2. **リリース前に強く推奨（半日以内）**: I-2（再投入閾値を 12 分に）、A-1（内部ルートの公開遮断）、F-1（パック購入後の確認）、F-2（Gemini 上限の明示メッセージ）、F-3（再生成失敗の戻り導線）、A-4（`.dev.vars` を gitignore）、A-10（`/qa/shelf-3d` 本番ゲート）
3. **リリース後 OK**: P-1〜P-4（保持・削除・runbook・ステージングログ）、A-2 / A-3 / A-5〜A-9、PR-3 / PR-4 / PR-6、F-4〜F-8、e2e の空白

ロールバック経路: Worker のバージョンロールバックと同世代 D1 / R2 の復元手順が `docs/operations/cloudflare-deployment.md` と `database-backup-restore-runbook.md` に記載済み。適用済みマイグレーション 2 本はいずれも加算的。

## 修正状況（2026-09-23）

本報告と訂正節の指摘に対する修正。検証ゲートの結果は末尾。

### ブロッカー
| # | 状態 | 修正内容 |
|---|---|---|
| I-3 | Fixed | 生成処理だけが書く専用の心拍列 `Book.generationHeartbeatAt`（D1 マイグレーション 0003/0004、加算的）を追加し、配信中は 1 分毎のキープアライブ、加えて各ページ・チャンク受け渡し・完了時に更新。取り残し判定は「本自身の最終シグナル」と「キュー全体の最新心拍」が両方古い場合だけ（`src/lib/generationLiveness.ts`）。キューが他の本を処理中なら順番待ちとみなす。`updatedAt`（タイトル編集でも動く）と未処理の本はキュー稼働の根拠にしない |
| I-1 | Fixed | 10 分毎の cron `*/10 * * * *` → `/api/cron/generation-watchdog` を追加。停止 1 回につきまず 1 回だけ再投入（`generationRequeuedAt` の CAS）、再投入から 7 分心拍がなく本自身も 12 分止まっていれば失敗・自動返金。再投入は 1 冊累計 3 回まで（Worker ごと落ちる本の無限再投入を防止）。走査は決済済みの本だけ。`/generate` のステータス確認と verify も同じ単一入口（`recoverStalledGeneration`）を使う |

### 強く推奨
| # | 状態 | 修正内容 |
|---|---|---|
| I-2 | Fixed | 30 秒判定 2 箇所を撤去し、再投入は `generationRecovery.ts` の単一入口に集約（webhook / verify の再送は自動で再投入しない）。verify からの復旧は所有権確認の後だけ（素の session_id 保持者は起動不可）。再投入は停止 1 回につき 1 回の CAS で重複排除し、心拍は触らない（キュー停止時に watchdog の時計を止めないため）。再投入の enqueue 失敗が外側の catch に落ちて返金される既存経路を遮断。再投入時は購入時 locale を Stripe metadata（まとめ払いは生成中タイトル）から復元 |
| A-1 | Fixed | `custom-worker.ts` が公開リクエストの `/api/internal/*` を 404（大文字・二重スラッシュ・%エンコード含む、`src/lib/internalRoutes.ts`）。forceFailure 経路で `Payment.bookId === bookId` を検証 |
| F-1 | Fixed | 棚ページが `?pack=success` を読み、最新パックが paid になるまで 3 秒毎に再取得。確認中・遅延中は購入ボタンを無効化。キャンセル時も表示 |
| F-2 | Fixed | `GeminiQuotaExceededError` を共通 500 ハンドラとプレビューで 503 +「本日のAI利用上限」に変換。決済作成とまとめ払いシート消費の前に残量（ページ数 + 6 呼び出し）を確認し、足りなければ決済させない |
| F-3 | Fixed | 失敗表示に「マイライブラリへ」を追加。文言を自動返金・シート返却・再生成時は元の本が残る実態に合わせた |
| A-4 | Fixed | `.gitignore` に `.dev.vars*` |
| A-10 | Fixed | `/qa/shelf-3d` を本番ビルドで `notFound()` |

### リリース後 OK とされていたが併せて修正
| # | 状態 | 修正内容 |
|---|---|---|
| P-1 | Fixed | Worker 内で動く保持ジョブ（`src/lib/emailRetention.ts`）を日次 cron `30 3 * * *` → `/api/cron/redact-emails` に追加。3 年超の `Payment.email` / `ShelfPack.email` を伏字化し、期限切れ 30 日超の `RecoveryToken` を削除。Node スクリプトは legacy と明記 |
| P-2 | Fixed | 表紙プレビュー画像を本の完成時・本の削除時に R2 から削除（`previewGeneratedAt` は残し 1 回制限を維持）。ポリシー ja/en に記載 |
| P-3 | Fixed | データ削除 runbook を D1 / R2 の手順に全面書き換え |
| P-4 | Fixed | console メールドライバはホスト環境で本文（マジックリンク）を出さず宛先もマスク |
| PR-6 | Fixed | ポリシー ja/en に保持期間と Cookie（機能目的のみ）を記載 |
| A-2 | Fixed | join token 解決に `checkShareViewRateLimit` |
| A-3 | Fixed | engagement ラベルから制御文字を除去 |
| A-6 | Fixed | Stripe の `charge_already_refunded` を返金成功として記録（冪等キーは 5xx もキャッシュするため不採用） |
| A-9 | Fixed | 既定（`--env` なし）設定のキュー名を `omoide-ehon-local-*` に分離。`npm run deploy` は環境指定なしでは失敗 |

### 本診断の範囲外で見つけて修正したもの
- LP の「お客様の声」（実名風の声・「1,284冊」「4.8★」）を非表示に。本番公開前の実績・評価表示は景品表示法（優良誤認）・ステマ規制上のリスク。実データと掲載同意がそろってから戻す
- LP FAQ の「所有者はコメントを削除できる」（未実装、PR-3）を、実装どおり「通報 → サポートが削除」に修正（ja/en）
- 再生成・まとめ払いの生成を再投入するとき、英語で購入した本が日本語で生成されうる不具合（locale 未伝播）

### 未対応（意図的に残したもの）
- A-5（HMAC 鍵ローテーション）、A-7（通貨検証、全価格 JPY で悪用不可）、A-8（PLAUSIBLE）、PR-3（コメント削除 API）、PR-4（APPI 外国第三者提供の開示、法務判断）、F-4〜F-7、F-8（`/terms` 不在。LP フッターの「利用規約」はリンクではなくテキスト）、e2e の空白
- ライブ環境でしか確認できない項目（前節）は引き続き要確認。新 cron 2 本の追加で Worker の cron トリガーは 4 本になる

### 敵対的レビュー（修正後 2 回）
- 1 回目: 心拍に `Book.updatedAt` を流用した初版に CONFIRMED 3 件（タイトル編集・未処理の本がキュー稼働扱いになり返金が無期限に延びる、cron が再投入窓を素通り）。専用心拍列と「再投入 → 猶予後に失敗」の段階制に作り直した
- 2 回目: CONFIRMED 2 件（テキスト生成中の心拍欠落で正常な本を誤返金しうる、Worker ごと落ちる本の無限再投入）と PLAUSIBLE 2 件を修正（キープアライブ、再投入上限、走査対象を決済済みに限定、完了時心拍の失敗を握りつぶし）
- 既知・未修正（既存挙動）: 5 回目の配信失敗時の forceFailure が生成を 1 回やり直してから失敗処理する（二重作業のみ、金銭影響なし）

### 検証ゲート（2026-09-23）
| ゲート | 結果 |
|---|---|
| `tsc --noEmit` | エラー 0 |
| `vitest run` | 133 ファイル / 1094 テスト 全緑 |
| `next build` | 成功 |
| D1 マイグレーション 0003 / 0004 | ローカル D1 に適用成功。**staging / production は未適用**（デプロイ前に `npm run db:migrate:staging` / `db:migrate:production`） |

### ステージング実地確認（2026-09-23 UTC）
- デプロイ: `omoide-ehon-staging` バージョン `ddf961db`（ロールバック先 `c67ea62a`）。D1 マイグレーション 0003 / 0004 をステージングに適用済み。cron 4 本（`0 3 * * *` / `0 4 * * 1` / `*/10 * * * *` / `30 3 * * *`）登録
- スモーク: `/api/internal/book-generation` と `/API//internal/...` は 404、`/api/cron/generation-watchdog` は無認証 401、`/qa/shelf-3d` は 404、LP にお客様の声なし
- 正常系（Stripe サンドボックス `cs_test_`、4242）: 棚作成 → 参加 → インタビュー 3 問 → 水彩 → 表紙プレビュー → ライト ¥1,280 → 決済 → 約 1 分半で完成（4 ページ、再投入 0 回）。完成時に `Interview.previewStorageKey` が NULL 化、`previewGeneratedAt` は保持（P-2）
- 異常系（キュー配信を一時停止して作り直しを購入）: 作成 16:12:45 → 16:17:47 に 1 回だけ再投入（`generationRequeueCount=1`、以降のポーリングで重複なし）→ 16:20 の cron は猶予中として何もしない（`scanned=1 requeued=0 failed=0`）→ 16:24:5x に `failed` + 自動返金（`Payment.status=refunded`）。元の本は `isLatest=1` のまま。失敗画面に新文言と「マイライブラリへ」を表示（F-3）
- 一時停止解除後、滞留していた 2 通は返金済みのため no-op（キュー処理 4 件すべて `ok`、`[ALERT]` なし）
- ログ: `[GENERATION_WATCHDOG]`・`[GENERATION_RECOVERY]`・`[STALE_GENERATION]`・`[REFUND] ... refunded` を確認
- 日次メール伏字化: 2026-09-24 03:30:44 UTC の初回実行で `[EMAIL_RETENTION] cutoff=2023-09-25T03:30:44.511Z payments=0 shelfPacks=0 recoveryTokens=0` を Workers Logs で確認（3 年超のデータなしのため 0 件が正常）
- ログレベル: 正常時の記録行が `console.error` のため Workers Logs で error に数えられていた問題を修正（コミット ba25bbc）。正常な集計は info、自動で処理された異常は warn、`[ALERT]` と実際の失敗だけ error。ステージング（バージョン `5769f17b`）で `[GENERATION_WATCHDOG] scanned=0 requeued=0 failed=0` が info で出ることを確認

## 修正状況（2026-09-24）

| # | 状態 | 内容 |
|---|---|---|
| PR-3 | Fixed | `DELETE /api/share/[uuid]/comments/[commentId]`。絵本の持ち主（book owner cookie）と、その本を棚に表示している幹事（shelf owner cookie + `ShelfBook` 行あり。棚から外した本・棚に出していない本は対象外）だけが削除可。非権限者・他の本のコメント ID はどちらも 404（存在を漏らさない）。削除は `{ id, bookId }` で絞る。engagement GET が `canModerate` を返し、共有ページのコメント欄に削除ボタンを出す（別タブで削除済みの 404 は再取得して一覧を同期）。LP FAQ（ja/en）とデータ削除 runbook を実装どおりに更新 |
| F-8 | Fixed（2026-09-25、法務確認待ち） | `/legal/terms`・`/en/legal/terms`（日本語が正本）を新設。事業者判断: 生成物は利用者が自由に利用・当社はサービス内表示等に限る／18 歳未満は保護者同意があっても利用不可／千葉地方裁判所。本棚作成・参加フォームに「利用規約に同意し 18 歳以上」の必須チェック、3 つの決済ボタン（プラン選択・再生成・まとめ払い）に規約・プライバシー・特商法への同意表示、コメント欄に同意表示、両フッターにリンク。敵対的レビューで損害上限が無償利用者に全部免責となる点・利用者間紛争の全部免責・プライバシーポリシーとの矛盾（「表示のみ」）・著作権保証文の誤り・消費者の住所地管轄を修正 |
| e2e の空白 | 一部 | `next dev` で Prisma が動かない問題の根因: `@prisma/client/wasm.js` は Node で `import('./query_engine_bg.wasm')` が undefined になる。dev サーバーのサーバーバンドルに限り `@prisma/client`（Node 版、同じ D1 アダプタ）へ差し替え（`next.config.mjs`）。本番ビルドは `wasm.js` のまま（`.next/server` で確認）。ローカル D1 に `--local` 固定で投入する `e2e/support/localD1.ts` と、棚作成 → 参加 URL → 共有ページで幹事がコメント削除・匿名には削除ボタンなし、の `e2e/shelf-comments.spec.ts` を追加 |

- 残り: `generation.spec.ts` / `share.spec.ts` の seeded DB 層 4 件は、旧 Postgres 向けの `npm run qa:book-data` に依存していてスキップされる。`localD1.ts` での投入に移せば動く。決済前ファネル・まとめ払い・再生成・マジックリンクの e2e も未着手
- 敵対的レビュー: CONFIRMED MEDIUM 1 件（幹事権限を `Interview.shelfId` で判定していたため、棚から外した本のコメントも消せた）→ `ShelfBook` 必須に修正。LOW のうち UI の 404 同期と、e2e を localhost 以外で走らせない skip を修正。未修正の LOW: 所有 cookie の値に不正な `%` があると engagement GET がその利用者だけ 500（既存の cookie 解析と同じ挙動）、DELETE は非公開・期限切れリンクでも所有者なら可（意図どおり）
- PR-4: Fixed（文言）。プライバシーポリシー「3. 生成AIへの入力」（ja/en）に、提供先（米国 Google LLC）・有料プラン利用・製品改善に使わないこと・違反検知目的の限定的な記録・データ処理補遺（DPA）に基づくデータ処理者としての処理・請求に応じた情報提供を明記。「5. 第三者提供」に業務委託の一文を追加。根拠は Gemini API Additional Terms（2026-04-28 更新版、2026-09-24 確認）。「個人情報保護法第28条の基準に適合する体制」とする整理は事業者としての法的判断で、専門家の確認が望ましい
- 検証: `tsc --noEmit` エラー 0 / `vitest run` 1108 テスト全緑（1 回目の全体実行で 1 件失敗、再実行 2 回で再現せず、テスト名は未特定）/ `next build` 成功 / Playwright は `--workers=1` で 5 passed・4 skipped（並列実行ではコールドな dev サーバーのコンパイル待ちで `page.goto` が 3 件タイムアウト）

### 利用規約の未解決点（2026-09-25、法務確認時に判断）
- 同意の記録がない: チェックはブラウザ側のみで、サーバーは同意の有無・版を保存しない（`Interview` / `Shelf` に `termsAcceptedAt` / `termsVersion` を足すには D1 マイグレーションが必要）。本変更より前に参加した人は規約を見ずにまとめ払いシートを使える
- （解決 2026-09-25）一部の挿絵が失敗した `partial` の本の扱い → 下の「partial の自動返金」
- 特商法表記にまとめ払い（人数パック）の価格・未使用シートの扱いがない
- サービス終了時に購入済みの本・共有 URL（ポリシー上は無期限）をどうするか
- 18 歳以上の確認は自己申告のため、未成年者取消（民法 5 条）時の返金の扱い
- 第 7 条の包括条項と第 8 条の無通知非公開の組合せ（消費者契約法 10 条）

### partial（一部の挿絵が未生成）の自動返金（2026-09-25）
事業者判断: 「生成が完了していない場合は全額返金」に partial を含める。生成済みの本は読者の手元に残す。
- 生成の完了処理（`processPayment.ts`）: 挿絵が `failed` / `pending` のページが 1 つでもあれば partial 扱いにして決済を自動返金（Stripe 返金、まとめ払いはシート返却）。`generating` 行は重複配信の途中経過かもしれないので数えない。キューのチャンク実行では最終チャンクの結果しか見えないため、ページ行を正とする。返金は表紙生成（遅い・任意）より前に行う
- 作り直し（regenerate）が partial になった場合は、失敗と同じ扱い: 新しい本は failed、`isLatest` は入れ替えず元の本が残り、決済は返金
- 日次の返金スイープ: 直近 3 日の `paid` 決済で、本が partial かつ `failed` のページがあるものを返金（取りこぼしの保険）。旧来の partial の本を一括返金しないよう期間を絞っている。1 件の失敗で全体を止めず、件数を `partialRefundsIssued` に記録
- メールでの復旧: 返金済みでも partial の本は復旧できる（他の理由の返金は対象外）。返金済み決済の確認画面は、所有者を本へ案内
- まとめ払い: partial の本を持つ参加者が同じインタビューでシートを再消費しようとすると、その本へ案内（無料の再試行ループを防ぐ）
- 文言を統一: 特商法表記・サポート・利用規約・LP FAQ・プラン選択・生成完了画面（ja/en）
- 敵対的レビューで CONFIRMED/PLAUSIBLE だった以下を修正: 重複配信で全ページ生成済みの本が返金される競合、返金と本の状態の不一致、過去分の一括返金、regenerate が完全な元の本を置き換える、返金が表紙生成の後で失われうる、まとめ払いの再試行ループ
- 返金目的の利用への対策（事業者判断 2026-09-25）: 同じ支払い元で直近 30 日に partial の返金が 3 件（まとめ払いはパック単位で 10 件）に達すると、以降は自動返金を保留して運用者が確認する（本は届く。利用規約第 5 条に明記）。日次スイープが直近 24 時間の partial 返金 10 件以上で `[ALERT][partial_refund_spike]`。手順は `docs/operations/refund-recovery-runbook.md`
- まとめ払いの決済（`shelfPackId` あり）は復旧メールの対象外にした。¥0 決済には幹事のメールが入っており、幹事が参加者の本を復旧できてしまうため
- ステージング検証: 故障注入（`STAGING_FORCE_IMAGE_FAILURE_PAGES`、ステージング限定・本番 Worker はこの変数があると起動拒否）と手順書 `docs/operations/partial-refund-staging-check.md` を用意。**実施は未（デプロイの承認待ち）**
- 残り: キューのチャンク経路を通しで確かめる自動テストはない（上の手順書で実機確認）

## 修正状況（2026-09-27）

詳細な手順、検証結果、コミットは [release-fix-queue-2026-09-27.md](./release-fix-queue-2026-09-27.md) に記録している。

### 本報告の残りの所見
| # | 状態 | 内容 |
|---|---|---|
| A-8 | Fixed | 公開切り替えは、既存の公開リンクを優先し、無ければ最新 1 行だけを公開にする。自動公開と競合して index 違反になったら、勝った公開リンクを使う |
| F-4 | Fixed（拡張） | 本・ライブラリ・参加ページ・共有ページから「みんなの本棚」へ行ける。共有ページの棚リンクは持ち主と幹事にだけ出す（下の 10b-1） |
| F-5 | Closed（仕様） | 回答期限は目安で、強制しない（当日の追加参加のため）。期限後は参加ページに「今からでも参加できます」と出す |
| F-6 | Fixed | LP の見本を「見本イメージ」と表記し、デモである旨を注記した |
| F-7 | Closed（仕様） | 各 Checkout の cancel_url は文脈ごとの戻り先を指す。`/checkout/cancel` は安全網として残す |
| e2e の空白 | Fixed | ローカル D1 のシードと dev 専用の claim で、決済前ファネル・まとめ払いの戻り・生成失敗・マジックリンク・参加ページを追加。スキップされていた 4 件も動くようにした。全 16 件 pass / 0 skip |
| partial 返金の staging 実地確認 | Done | §1〜§7 すべて期待どおり（バージョン `1f775bf4`） |

### 今回見つけて直したもの
- **C-1**: コメントの表示名が AI 判定の対象外だった。本文と同じ 1 回の判定に含め、名前が原因なら「コメントかお名前に…」と伝える。実名の表示名そのものは拒否しない。
- **SEC（Critical）**: `next` <16.3.3 の未認証 RCE 勧告。`next` 16.3.6 と `wrangler` 4.141 に上げた。残りは受容済みの prisma CLI（ビルド時のみ）の 3 件。
- **10b-1（Medium）**: F-4 の初版は、匿名の共有閲覧者にも棚 URL を返していた。棚 URL は参加リンクとまとめ払いシートへの入口（AR-001）なので、持ち主と幹事だけに限定した。
- **11a**: staging の Stripe に webhook エンドポイントが無かった。絵本は verify で完了していたため気づかれず、まとめ払いは永久に pending になっていた。staging は登録済み。**本番も登録が必要**。

### 本番へ進む前に残っていること（ドメイン確定後）
- `env.production.routes` のカスタムドメイン、本番の secret、`db:migrate:production`（0001〜0004）、D1/R2 のバックアップと復元の演習、`release:preflight:production --domain`。
- **本番の Stripe webhook エンドポイントの作成**と、その署名シークレットの登録。本番 URL への replay 確認。
- 利用規約の法務確認（上の「利用規約の未解決点」）。
- 旧 DB データは無い（新規ローンチ、2026-09-27 事業者判断）ので、データ移行と照合は不要。

