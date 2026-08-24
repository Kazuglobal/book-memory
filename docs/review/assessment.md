# リリース前レビュー診断報告 — おもいでえほん (omoide-ehon)

- 実施日: 2026-07-07
- 対象: `omoide-ehon/`(Next.js App Router + Prisma/PostgreSQL + Stripe + Gemini)。`book-memory/` は対象外
- ブランチ: master / デプロイ先: Vercel 本番
- 過去監査: [2026-06-11 包括監査](../audits/2026-06-11-pre-release-comprehensive-audit.md) — 本報告の §過去監査の追跡 で Fixed/Open/Partial を更新
- 手法: 6系統の並列静的調査(API認可 / 決済整合性 / データ層・ストレージ / プライバシー・法務 / コード品質 / 完成度・UX)+ 型チェック・全 Vitest・npm audit の実行。High 以上および採用判断に効く指摘はリード(本セッション)が file:line を再検証。`.env` 系は一切未読
- **結論(先出し): 条件付き Go 候補 — コードに Critical はゼロ。ブロッカーはプライバシー開示の2件(High)と本番環境側の未確認項目のみ。** 決済・認可・データ層はいずれも「リリース阻害級の欠陥なし」で3調査が一致した

## ブロッカー候補サマリ

| # | Severity | 軸 | 問題 | リード検証 |
|---|----------|-----|------|-----------|
| PR-1 | High | プライバシー | AI(Gemini)送信の開示が、実際に思い出を入力する接点(参加者 join・ソロ interview・コメント欄)に存在しない。開示があるのは幹事の本棚作成画面(`ShelfCreateForm.tsx:341`)のみ | 済(grep で全接点確認) |
| PR-2 | High | プライバシー | プライバシーポリシー「1. 取得する情報」に email(復旧用に自社DB保存)・コメント・いいねが未記載。機能追加に開示が追随していない | 済(`legal/privacy/page.tsx:13` 実読) |
| — | High | 依存 | `npm audit` high 3件: undici(推移的)、vite 8.0.x(dev依存・Windows NTLM ハッシュ漏えい等)。`npm audit fix` で解消見込み | 済(実行出力) |

Critical: 0件。上記以外に High なし。

## 軸1 — セキュリティ & プライバシー

### [High] PR-1: AI送信開示がデータ主体の入力接点にない(CONFIRMED)
- Evidence: 開示文言「外部AIサービスで処理されます」は `src/components/ShelfCreateForm.tsx:341` のみ。`ShelfJoinForm.tsx`(参加者=実際の入力者)・`src/app/interview/[interviewId]/page.tsx`・`ShareEngagementPanel.tsx`(コメントは `moderateShareComment` で Gemini に送信される)に AI 言及なし
- Risk: 機微な人生エピソードを入力する高齢ユーザーが、米国 Google への送信を入力時点で認識できない。既存チェックリストの「開示済み✅」は幹事画面のみで成立
- Fix: join フォームの同意文に AI 処理を1行追記+interview 画面とコメント欄に短い開示リンクを追加

### [High] PR-2: プライバシーポリシーと収集実態の乖離(CONFIRMED)
- Evidence: `src/app/legal/privacy/page.tsx:13` の取得情報は「同窓会名・表示名・思い出文章・カード情報」のみ。実際は `Payment.email`(schema:83)・`ShelfPack.email`(schema:138)・`BookComment.displayName+body`(schema:182)・`BookLike.visitorIdHash`(schema:172) を保持
- Fix: 取得情報にメール(絵本復旧用)・コメント・いいね匿名識別子を追記。「3. 生成AIへの入力」にコメントのモデレーション送信を追記。EN 版も同期

### [Medium] PR-3: 本棚オーナーがコメントを削除できない(CONFIRMED)
- Evidence: `api/share/[uuid]/comments/route.ts` は POST のみ。owner 用削除 API/UI なし。防御は Gemini 事前モデレーションのみ
- Fix: owner cookie 認証付き削除 API+UI、またはコメント機能をオプトイン化

### [Medium] PR-4: 外国第三者提供(米国Google)の APPI 開示が薄い(PLAUSIBLE — 法務判断要)
- Evidence: `legal/privacy/page.tsx:21` は「Google のポリシーに従い処理」のみ。移転先国・保護措置・委託/第三者提供の整理なし

### [Medium] D-1: 表紙プレビュー画像(似顔絵を含みうる)が削除されない(CONFIRMED・リード検証済)
- Evidence: `previewImage Bytes?`(schema:22) への書込は `preview/route.ts:118` のみ。null 化・削除処理はコード全体に存在しない。Book 削除でも残存
- Fix: 生成成功時 or 期限経過で `previewImage=null` にクリア。削除 runbook に追記

### [Medium] D-2: `ShelfPack.email` がレダクション対象外(CONFIRMED・リード検証済)
- Evidence: `scripts/redact-old-payment-emails.mjs` は `prisma.payment` のみ対象(:51,:65)。data-deletion-runbook も Payment.email のみ言及
- Fix: redact スクリプトと runbook に ShelfPack.email を追加

### [Medium] D-3: メール保持期限(過去監査 M-2)が手動運用のまま(CONFIRMED)
- Evidence: `vercel.json` の cron は refund-sweep / stripe-reconcile のみ。redact 用 cron なし。runbook は「Run monthly」と手動指示
- Fix: `CRON_SECRET` ゲートの redact cron を新設、または「手動運用で受容」を明示してクローズ

### [Low] A-1: `GET /api/share/shelf/[uuid]` にレート制限なし(CONFIRMED)
- Evidence: `share/shelf/[uuid]/route.ts:7-66` に rateLimit 呼び出しなし(対照: `share/[uuid]/route.ts:95` にはある)。重いネストクエリを無制限に叩ける(UUID なので列挙は不可)
- Fix: `checkShareViewRateLimit` を同形で追加

### [Low] その他セキュリティ
- A-2: join token 照会にレート制限なし(返却情報は既知値のみ・実害限定)
- A-3: いいね/エンゲージメントの visitorId はクライアント提供値(水増し可・レート制限で上限担保。匿名ゲストブックの内在リスクとして許容判断可)
- A-4: 復旧マジックリンクのトークンが URL クエリ露出(HMAC+30分TTL+列挙対策済みで一般的トレードオフ内)
- P-1: 返金 API に冪等キーなし(全額返金のため Stripe 側で二重返金は構造的に不可。false-negative は週次照合が回収)
- P-2: 決済整合チェックが通貨未検証(現状悪用不可。多層防御の欠落のみ)
- P-3: **まとめ払い ¥0 決済の生成失敗時、シート返却が DB 例外で失敗すると自動復旧経路がない**(refundSweep は manual_required 止まり、stripeReconcile は `stripePaymentIntent: not null` で対象外)。まとめ払いを本番有効化するなら塞ぐべき
- PR-5: 共有 OG メタデータに作成者名・表紙が露出(仕様なら許容)
- D-5: プレビュー生成の TOCTOU で Gemini 二重課金の可能性(コストのみ・データ不整合なし)

### 問題なしを確認した領域(3調査+リード検証の一致)
- 認証: HMAC 署名 httpOnly cookie(book/interview/shelf ドメイン分離)、`timingSafeEqual`、本番 fail-closed(`assertProductionRuntimeConfig` がモジュールロード時に必須設定を強制)
- 全 mutation に same-origin 強制、全パス ID に CUID/UUID 検証、zod 入力検証
- IDOR: 所有リソースの全 GET が ownership 再検証。画像は owner または生存 public ShareLink のみ(SEC-007 方針が表紙プレビュー含む新機能でも一貫)
- `/api/dev/simulate-payment`: `NODE_ENV=development` かつ loopback の二重ガードで本番 404
- cron: `CRON_SECRET` Bearer、本番 fail-closed
- Stripe webhook: 署名検証→paid 必須→冪等(updateMany claim)→金額/metadata 整合。不一致は自動返金せず手動レビュー行き
- 二重課金/二重生成/二重返金: アプリ層+DB 部分ユニークインデックスの多層防御
- まとめ払い: 楽観ロックの原子的シート消費、未購入パック redeem 不可、金額照合あり
- パストラバーサル: `SAFE_PATH_SEGMENT` 許可リスト+CUID 検証で脱出不能。signed URL は TTL 300s
- ログ PII: `[ALERT]`/console.error は全て id ベース。email・本文の混入なし
- noindex: 共有・棚ページに適用済み。復旧フローはメール列挙不可

## 軸2 — コード品質

### 過去負債の追跡
| 項目 | 6/11時点 | 現在 | 判定 |
|------|---------|------|------|
| M-4 CSP unsafe-inline | 指摘 | nonce 移行+本番 enforce デフォルト(de5e426) | Fixed |
| L-3 軽微負債 | 指摘 | 大半解消 | Fixed |
| L-1 ドキュメント乖離 | 指摘 | delivery-report.md 等に残存(U-6) | **Open** |

### 発見事項
- [Medium] Q-1: セキュリティ核 `ownershipSigning.ts`(61行)に直接テストが1件もない。本番フォールバック遮断(:26-35)や長さ不一致ガードが回帰しても無検知 → characterization テスト追加を推奨
- [Medium] Q-2: ~~未使用依存 `three` / `@react-three/fiber` / `@types/three`(src 全体で import 0件。`ShelfScene.tsx` は純 CSS/DOM)→ 削除~~ **解消(2026-08-02)**: `/shelf/[shareUuid]` の3D本棚(`src/components/shelf3d/`)が `three` と `@react-three/fiber` を実際に使用するようになったため、この3つは**削除してはいけない**。`@react-three/drei` は現在も未使用なので削除候補のまま。
- [Medium] Q-3: 未テスト lib — `browserStorage.ts`(importer 6)/ `generationStatus.ts` / `readBooks.ts`
- [Low] Q-4: 400行超コンポーネント3件(ShelfScene 503 / BookViewer 482 / Book 410)。800行超はゼロ

### 機械計測サマリ
| 軸 | 値 | 判定 |
|----|-----|------|
| `: any` + `as any`(非生成) | 0 | 優秀 |
| console.log/debug(非生成・非テスト) | 0 | 優秀 |
| TODO/FIXME/HACK | 0 | 優秀 |
| 空 catch | 0 / 64 catch | 良好 |
| 800行超ファイル(非生成) | 0 | 良好 |
| 未使用依存 | `@react-three/drei` のみ(three / @react-three/fiber は3D本棚で使用中) | drei は要削除 |

## 軸3 — プロダクト完成度

### 主要フロー
| フロー | E2E 配線 | 備考 |
|--------|---------|------|
| 本棚作成→参加→インタビュー→決済→生成→絵本 | ✅ 全リンク実在 | |
| 共有(/share/[uuid])・棚内ナビ | ✅ | |
| 復旧(/recover) | ✅ | 本番は EMAIL_DRIVER 設定必須(未設定は 503) |
| **ソロ(1人で作る)** | ⚠️ **UI 入口なし** | U-1: `POST /api/interviews` の UI 呼出は `ShelfJoinForm.tsx:41` のみ(リード検証済)。全 CTA が `/shelf/new` 行き。API はソロ対応済みだが画面がない |

- [Medium] U-1: ソロフロー入口の不在 — **仕様分岐点**。本棚ファーストへ転換したなら CLAUDE.md 更新のみ、ソロを残すなら LP に導線新設
- [Low] U-3: `/checkout/cancel` は到達不能なオーファン(cancel_url は plan-select 等に直接戻る)
- [Low] U-4: `/qa/book-viewer`(QA ハーネス)が本番公開・noindex なし
- [Low] U-6 / PR-6: ドキュメント乖離 — delivery-report.md「SQLite・共有30日」は実態(PostgreSQL・実質無期限)と不一致。CLAUDE.md の join ルート記載も実装(`/join/[joinToken]`+`POST /api/interviews{shelfToken}`)と不一致。LP コピーに「利用規約」文言が残るが `/terms` ページ・リンクは不存在

## 軸4 — ユーザビリティ / UX / a11y

- [Medium] U-2: **EN ユーザーは LP 直後に日本語の壁** — `/en` は EN 化済みだが CTA 先の `/shelf/new` 以降は全て日本語ハードコード。`layout.tsx:95` は `lang="ja"` 固定。EN スコープを正直に切る(EN LP を案内止まりにする)かフローを i18n 化するかの判断が必要
- [Low] U-5: 絵本ビューアが矢印キーでめくれない(前後ボタンはフォーカス可能なので要件は満たす)
- 良好: reduced-motion 実装は本物(useTurnMotion:67 ほか)。画像 alt 適切。決済失敗/返金/生成失敗/リンク失効の各状態に専用表示。文字サイズ切替あり(シニア配慮)

## ビルド / 型 / テスト / 依存

| チェック | コマンド | 結果 | 主要出力 |
|----------|---------|------|---------|
| 型 | `npm run typecheck` | ✅ 合格 | エラー0 |
| ユニット/コンポーネント | `npx vitest run` | ✅ 実質全緑 | 633件中632合格。失敗1件(`book-generation-access.test.ts` 非オーナー404)は単体再実行で7/7合格 — 並列負荷起因の flaky(タイムアウト5s)。プロダクトバグではない |
| 依存監査 | `npm audit` | ⚠️ high 3 | undici(推移的)、vite 8.0.0-8.0.15(dev依存)。`npm audit fix` で解消可の表示 |
| ビルド | `npm run build` | 未実行 | Phase 4 で実行予定 |
| E2E | `playwright test` | 未実行 | 実行にはローカル環境(DB 等)が必要。Phase 4 で判断 |

## §本番環境でしか確認できない項目(静的解析の限界)

`docs/operations/external-release-evidence.md` で追跡中 — **現在4項目すべて Pending**:
1. リモートストレージ削除・ライフサイクルの実機確認(supabase バケット)
2. DB バックアップ→リストア演習(1回も未実施)
3. 返金・データ削除フローの人間レビュー(ローンチ地域ごと)
4. Stripe ダッシュボード設定(税・領収書・返金ポリシー)

加えて本レビューで確認できないもの:
5. Vercel 本番の環境変数一式(`assertProductionRuntimeConfig` が起動時に強制するため、欠落は初回デプロイで顕在化する設計)
6. **Stripe live モード検証** — `npm run stripe:verify:live` を本番キーで実行した証跡
7. Sentry / ログドレインの `[ALERT]` アラートルール(過去監査 H-3 のインフラ側 — Open)
8. Vercel Pro プラン(maxDuration=600 が前提)・KV/Upstash レート制限ストア・EMAIL_DRIVER(復旧フロー有効化)
9. Gemini の GCP 課金アラート(過去監査 M-8 — Open)

## 過去監査(2026-06-11)の追跡

| 指摘 | 状態 | 根拠 |
|------|------|------|
| H-1 購入絵本の復旧手段なし | **Fixed**(コード) | /recover + メールマジックリンク実装。本番は EMAIL_DRIVER 必須 |
| H-2 40p 生成タイムアウト | **Partial** | maxPages 20 に緊縮済み。ジョブ化(恒久対応)は未着手 |
| H-3 アラート配線 | **Partial** | コード側([ALERT]・sweep・reconcile)完了。インフラ側(Sentry/ドレイン)未 |
| H-4 非公開化 UI | Fixed | ShareDialog PATCH 実装 |
| M-1 参加者の公開同意 | Fixed | ShelfJoinForm 同意チェック(リード検証済) |
| M-2 PII 保持期限 | **Open** | D-3(手動 redact のみ・cron なし)+ D-2(ShelfPack.email 対象外) |
| M-3 rate limit clientKey | Fixed | 信頼プロキシ必須・fail-closed |
| M-4 CSP unsafe-inline | Fixed | nonce 移行+enforce デフォルト |
| M-5 モデレーションなし | Fixed | fail-closed 実装 |
| M-6 Shelf 所有者権限 | Fixed | owner token + 管理 UI(891d852) |
| M-7 画像配信コスト | Fixed | supabase ドライバ 302 |
| M-8 Gemini SPOF/コスト | **Partial** | 日次クォータガード済み。GCP 課金アラート未 |
| L-1 ドキュメント乖離 | **Open** | U-6 参照 |
| L-2 visitorId | Open(許容判断可) | A-3 と同根 |

## リリース判定(Phase 5 最終・2026-07-07)

Phase 3 で実装した修正(ユーザー承認スコープ T-01〜T-08 + 仕様決定の反映):

| チケット | 内容 | コミット |
|----------|------|---------|
| T-01 (PR-1) | AI送信開示を join 同意文・interview 画面・コメント欄に追加 | bff76cd |
| T-02 (PR-2) | プライバシーポリシー取得情報の実態同期(ja/en) | bff76cd |
| T-04 (P-3) | まとめ払い¥0決済のシート返却を $transaction 化+sweep 回収分岐(テスト5件追加) | 74c4b8f |
| T-05 (A-1) | 公開本棚 API に share:view レート制限追加(テスト追加) | eec921c |
| T-06 (Q-1) | ownershipSigning の characterization テスト9件 | (test コミット) |
| T-07 (D-2) | ShelfPack.email を redact スクリプト+runbook に追加 | (D-2/U-4 コミット) |
| T-08 (U-4) | /qa/book-viewer に noindex | 同上 |
| U-1 決定 | 本棚ファーストが仕様 — CLAUDE.md 更新(外側リポジトリ、コミットは index.lock 解消待ち) | — |
| T-03 | npm audit fix — 脆弱性0件に | (chore コミット) |

Phase 4 検証結果(実出力ベース):

| 基準 | 現状 | 判定 |
|------|------|------|
| Critical/High のセキュリティ・プライバシー未解決なし | PR-1/PR-2 修正済み。npm audit 0件 | ✅ |
| 主要フロー E2E 動作 | 配線健全。本棚ファーストは仕様として確定・docs 反映 | ✅ |
| ビルド・型・テスト合格 | tsc エラー0 / vitest **648/648 全緑** / next build 成功 | ✅ |
| 敵対的レビュー | 新規コンテキストのレビュアーが反証を試み CONFIRMED 欠陥ゼロ | ✅ |
| 秘密情報の非露出・本番設定 | コード側✅ / **本番側は §Live-system 9項目が未確認のまま** | ⚠️ 運用者タスク |
| 脆弱ユーザー配慮 | AI開示をデータ主体の全入力接点に配置済み | ✅ |
| ロールバック経路 | 本変更にスキーマ変更なし → Vercel デプロイ revert のみで戻せる。DB リストア演習は未実施(§Live-system 2) | ✅(変更分) / ⚠️(全体) |

### 総合: **条件付き Go(日本市場)**

- **コード面は Go** — ブロッカーはすべて解消し、検証・敵対的レビューを通過。
- **リリース実施の条件**: §Live-system の9項目(バックアップ復元演習、Stripe live 検証 `npm run stripe:verify:live`、Sentry/ログドレインの [ALERT] アラートルール、EMAIL_DRIVER・KV ストア・Vercel Pro の本番設定、external-release-evidence.md の4証跡)は**コードでは代替できない運用者タスク**として残存。これらを埋めるまで課金ユーザーの受け入れ開始は推奨しない。
- **海外市場は No-Go(別トラック)** — EN はLP/法務ページまで(U-2)。海外顧客受け入れには フロー i18n + Stripe Tax 設定 + EN 法務の人間レビューが必要。
- リリース後推奨(非ブロッカー): D-1(プレビュー画像クリア)、D-3(redact cron 化 or 手動運用の明示受容)、PR-3(コメント削除)、Q-2(`@react-three/drei` のみ削除。three / @react-three/fiber は3D本棚で使用中なので残す)、U-6 残り(delivery-report.md の SQLite/30日記載修正)、PR-4(APPI 文言の法務確認)。
