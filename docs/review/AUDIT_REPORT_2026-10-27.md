# UX 総点検 監査レポート（2026-10-27）

契約・キュー・逸脱ログの詳細は [ux-audit-2026-10-27.md](ux-audit-2026-10-27.md) にまとめた。この文書は `AUDIT_AND_IMPROVEMENT_BRIEF_JA.md` §7 の形式で結果を要約する。

## 1. 実施範囲・対象環境・確認できなかった範囲

- **範囲**: LP（`/` `/en`）と利用導線の全画面。棚作成・棚・参加・インタビュー・絵柄・プラン・決済戻り・生成中・本・ライブラリ・共有・復元・法務・サポート・404/エラー。日英、PC/スマホ、キーボード、reduced-motion。
- **環境**: ブランチ `fix/ux-audit-2026-10-27`（origin/main d88af4c 起点）、ローカル dev（`next dev --webpack -p 3100`）、ローカル D1。Stripe はテストキーを確認したうえでモックで検証し、実 Stripe は呼んでいない。
- **確認できなかった範囲**:
  - 実機 Safari / LINE 内ブラウザ（chromium のエミュレーションのみ）。
  - スクリーンリーダーでの音声確認（axe とアクセシビリティツリーで代替）。
  - 実 Stripe（テストモード）での「戻る→再購入」（vitest のモックで状態遷移を証明）。
  - ~~実 AI 生成~~ → **2026-10-28 に確認済み**。最初の 1 冊は Gemini の前払いクレジット切れ（402 RESOURCE_EXHAUSTED）で失敗したが（失敗画面はこのとき実物で確認）、ユーザーの課金後に 2 冊目（承認の範囲内）を実行した。インタビューの AI の質問 5 回と、ライトプラン 1 冊（本文・4 ページの挿絵・専用の表紙）が 25 秒で完成し、本・共有（スマホ・PC）・3D の本棚・ライブラリ・`/generate` から本への転送を、コンソールエラー 0・画像の読み込み失敗 0 で確かめた。
  - 3D の本棚で本を開いて読む（「よむ」）操作は、メモリの空きが少なかったため実画像では確かめていない。
  - 本番・ステージング・公開サイトの現況。

## 2. 導線ごとの健全性（修正後）

評価: 良好 ／ 要改善 ／ ブロッカー。「修正前」は今回の実機監査・コード読み・敵対的レビューで確認した状態、「修正後」は最終の UX スイープ（183 画面）と E2E・vitest の結果による。

| 導線 | 修正前 | 修正後 | 主な根拠 |
|---|---|---|---|
| LP（`/`、`/en`） | 要改善（旧ブランド名、所要時間の矛盾、モバイルでナビ・言語切替が隠れる、料金カードのはみ出し、コントラスト、小さなドットとリンク） | 良好 | UX-00・07・08・R10・R13・R14 |
| 本棚づくり（`/shelf/new`） | 要改善（コントラスト、サーバーのエラーを「通信エラー」と案内） | 良好 | UX-06・R10 |
| 本棚（幹事・閲覧者、3D・一覧） | 要改善（参加 URL 更新の反映漏れ、「作成中」がいつまでも残る／回答中の人が消える、未読バッジのコントラスト） | 良好 | UX-09・AR-07・R10・R11 |
| 参加（`/join`） | 要改善（二重送信、締切の案内のコントラスト、小さなリンク） | 良好 | UX-04・R10・R11 |
| インタビュー | 要改善（ラベル・読み上げ・フォーカス、下書きの消失／二重送信、誤った「通信エラー」） | 良好（回答の冪等性は保留） | UX-12・19・AR-08・09・RR-09 |
| 絵柄・プラン選択 | 要改善（未完了・作成済みの行き先、コントラスト、特商法リンクの大きさ） | 良好 | UX-10・R10・R11 |
| 決済（Stripe へ／戻る／完了） | **ブロッカー**（戻ると二度と買えない、決済完了ページの行き止まり、言語の取り違え） | 良好（モックで検証。実 Stripe は未実施） | UX-01・04・R08・AR-02〜05・RR-01〜04・SEC-01 |
| 生成中・生成失敗 | **ブロッカー**（失敗が行き止まり、失敗本を買い直すと支払いだけ取られる） | 良好（実生成は Gemini 残高切れのため失敗画面のみ実物で確認） | UX-02・R02・AR-01・AR-P2 |
| 本（閲覧・再生成） | 要改善（操作の入れ子、ラベル、再生成カードの折り返し・黙って移動、最新でない本の再生成） | 良好 | UX-12・R03・AR-06・RR-08・RR3-01・02 |
| ライブラリ | 要改善（キーボードで開けない、失敗した本が消える、作成中の本を削除できる） | 良好 | UX-05・RR-05・RR3-04 |
| 共有ページ | 要改善（矢印キーの横取り、偽の「コピーしました」、押せない Reply、通知がシートに隠れる） | 良好 | UX-11・AR-P1 |
| 復元 | 要改善（二重送信・固着） | 良好 | UX-04 |
| 法務・サポート | 要改善（コントラスト、小さなリンク） | 良好 | UX-R01・R11 |
| 404・エラー | **ブロッカー**（error.tsx が無く素の画面） | 良好 | UX-03 |

## 3. 発見事項と対応

キュー（UX-00〜19、UX-R01〜R14、敵対的レビューの AR・RR・RR3、自動セキュリティレビューの SEC-01）の全件、優先度・根拠・状態・コミットは [ux-audit-2026-10-27.md のキュー](ux-audit-2026-10-27.md#キュー) を参照。

- P0 は 2 件で、どちらも修正済み。UX-01（決済画面から戻ると二度と購入できない）と、AR-01（失敗した最初の本を買い直すと、支払いだけ取られて本も返金も無い。今回の修正で正規の導線になったため見つかった）。
- 敵対的レビューを 3 回（4 観点 29 エージェント → 修正コミットの反証 → さらにその反証）と、コミット後の自動セキュリティレビューを行った。決済の修正から新しい不具合が段階的に見つかり（RR-01・RR-04・SEC-01・RR3-01）、すべて再現テストで赤にしてから直した。

## 4. 修正内容

すべて `fix/ux-audit-2026-10-27` のローカルコミット（未 push）。各修正には、修正前に赤であることを確かめたテストがある（書けない場合はキュー文書に理由を記録）。

| ID | 何を直したか | 主な変更ファイル | テスト | コミット |
|---|---|---|---|---|
| UX-01（P0） | 決済画面から戻ると二度と買えない。同じ条件なら同じ Stripe セッションを再開し、違えば失効→pending を failed（条件付き更新）→新規作成。期限切れの webhook でも pending を外す | `lib/pendingCheckout.ts`、`api/checkout`、`api/shelf-packs/redeem`、`api/webhooks/stripe` | pending-checkout ほか 7 ファイル | 4e8c1ce |
| AR-01（P0） | 失敗した最初の本を買い直すと、支払いだけ取られて本も返金も無い。初回の claim と同じバッチで失敗本の isLatest を外し、それでも作れない競合は返金へ | `lib/d1Atomic.ts`、`lib/processPayment.ts` | 実スキーマの node:sqlite で D1 の SQL を実行するテストほか | 70c8f54 |
| AR-02〜05 | 初回購入の検索に type が無い／シート引換が先に失効させる／削除済みの本の決済で 60 秒待たせる／言語を切り替えると前の言語のセッションに戻る | `api/checkout`、`api/shelf-packs/redeem`、`lib/pendingCheckout.ts` | route・lib・shelf-pack の vitest | 70c8f54 |
| UX-02・R02 | 生成失敗が行き止まり（「もう一度作る」、失敗本の /book は /generate へ、4xx で確認を止める、失敗時は 100% を出さない） | `GenerationProgress`、`generate`・`book` ページ | 生成まわり 7 ファイル、e2e F-3 | 9f70a34、37e49c2 |
| UX-03 | `error.tsx`・`global-error.tsx`（日英、再試行、エラー ID、帰り道） | `app/error.tsx`、`app/global-error.tsx` | error-boundaries | e3b58d5 |
| UX-04 | 二重送信とボタン固着（参加・パック・決済完了・復元） | 各フォーム、`CheckoutSuccessClient` | 5 ファイル | 6dadfb5 |
| UX-05 | ライブラリの本カードがキーボードで開けない。失敗した本も一覧に残す | `BookCard`、`library/page.tsx` | book-card、library-page | fab7efc |
| UX-06・AR-09 | HTML の 5xx を「通信エラー」と案内していた（共通の `readApiResponse` に統一） | `lib/clientApi.ts` と 18 コンポーネント | client-api、server-error-messages、interview-chat | ea06159、7ffc6a9 |
| UX-07・00・08 | LP: 旧ブランド名、所要時間の矛盾、モバイルのナビ・料金・ドット・デモ・reduced-motion | `components/lp/omoide/*` | lp-* の vitest | fcda628、8ce660f、0d845c9 |
| UX-09・AR-07 | 棚: 参加 URL 更新の反映、「作成中」と人数がいつまでも残る／回答中の人が消える | `ShelfManagePanel`、`lib/shelfView.ts`、棚ページ | shelf-view、shelf-manage-panel | 471e0de、cb523da |
| UX-10・R08 | プラン選択の行き先（未完了・絵柄なし・作成済み）、決済完了ページの行き止まり | `plan-select`、`lib/funnelGate.ts`、`CheckoutSuccessClient` | plan-select-guards ほか | 7d90153、6dadfb5 |
| UX-11・AR-P1 | 共有ページ: 矢印キーの横取り、通知の隠れ、偽の「コピーしました」、押せない Reply | `ShareBookView`、`ShareDialog`、`ShareEngagementPanel` | share-ux | e5cec80、c8418a6 |
| UX-12・13・R01・R03・R04・R07 | a11y（ラベル、ライブリージョン、フォーカス移動、スキップリンク、h1、入れ子の操作、role="alert"）、ヘッダーのコントラスト、タップ領域 | 多数 | 各 a11y テスト | 6625539、68a5d6b、1a7f43c、47d04e8、a7adaee、2660e89 |
| UX-R10・R11 | 残っていたコントラスト不足（ink-3 と、白文字を載せるコーラル）と、単独行の小さなリンク | `globals.css`、`tailwind.config.mts`、`omoide.css` ほか | design-token-contrast、tap-targets | 6972451 |
| UX-14 | /en のタイトル重複、OGP 画像の形式と寸法 | `en/page.tsx`、`layout.tsx`、`public/og.jpg` | seo 系 | e27c16f |
| UX-18 | サーバー（UTC）とブラウザ（JST）で日付がずれる | `i18n/request.ts` | i18n-request-timezone | 8907deb |
| UX-19・AR-08 | 書きかけの回答の保存と、保存済みの回答を下書きに戻さない | `InterviewChat` | interview-chat-a11y | 47d04e8、7ffc6a9 |
| AR-06 | 作り直し済みの本の再生成で、黙って別の本へ移らない | `RegenerateCheckoutCard` | checkout-buttons-submit | 44fc5f0 |
| UX-17・R12 | 全ルート × 画面幅 × 言語の UX 自動点検（axe 付き）と誤検知の除去 | `e2e/ux-sweep.spec.ts`、`e2e/support/uxMetrics.ts` | （点検そのもの） | a48e0c4、2a2f32f |
| UX-R13 | 最終点検で LP に残ったコントラスト不足（飾りの背表紙、見本の表紙の小さな文字、料金カードの説明） | `Bookshelf`、`ShelfScene`、`CoverScene`、`Pricing` | design-token-contrast（色の組を計算） | 0ce3fc6 |
| RR-01〜05・08 | 再レビュー: シートで作った本を消すとカードでも買えない／生きている本がある interview への初回購入／引換で支払い済みの人に誤った案内・最後の枠の競合／作成中の本の削除／最新でない本の再生成 | `lib/pendingCheckout.ts`、`api/checkout`、`api/shelf-packs/redeem`、`api/books/[bookId]`、`BookCard` | pending-checkout、route、shelf-pack、book-route、book-card | 7da4838 |
| RR-09 | 下書きを「何問目の答えか」で判定（同じ文面の正当な下書きを消さない） | `InterviewChat` | interview-chat-a11y | a2dc2ff |
| SEC-01 | 同じ interview にまとめ払いの枠を 2 回渡さない（自動セキュリティレビュー） | `api/shelf-packs/redeem` | shelf-pack | db57920 |
| RR3-01〜06 | 3 回目の再レビュー: 旧版のタブからの再生成は新しい版へ案内／一部完成で終わった再生成が作り直しを妨げない／引換の読み取り失敗で本への案内を妨げない／再生成中は最新の本を削除させない／返金審査中の本の削除を [ALERT] で追跡／旧形式の下書き | `api/checkout`、`lib/pendingCheckout.ts`、`api/books/[bookId]`、`InterviewChat` | checkout-route-regenerate、pending-checkout、book-route、interview-chat-a11y | 180278c |
| UX-R14 | LP のカスタムプランの説明のコントラスト | `Pricing` | UX スイープ（assert） | 4f40873 |
| UX-R09・UX-R05（P3 の続き） | 表紙なしのミニ表紙とカードで、長い題名を枠内で折り返す。日本語の見出し（h1〜h3）と本棚へ戻るボタンを語の途中で折り返さない（`word-break: auto-phrase`。Chromium のみ、他は従来どおり） | `ShelfAccessibleList`、`globals.css` | shelf-mini-cover-title、ja-phrase-wrap ＋ Chromium での測定 | 93f5d21 |
| UX-R06 の一部（P3 の続き） | 3D 本棚の影を非推奨でない PCFShadowMap で頼み、毎回の警告を消す（見た目は同じ） | `ShelfCanvas` | shelf3d-shadows | bb741a6 |
| UX-12 の残り（P3 の続き） | 本棚作成後のタブを ←→・Home/End で切り替え、Tab で止まるのは選択中のタブだけにする | `ShelfCreateForm` | shelf-create-form | 7cfd6a8 |
| UX-R15（P3 の続き） | 本を表示した直後の ↓ キーが効かない一瞬をなくす（負荷時だけ落ちるテストの原因）。生成状況のテストでルートをテストごとに読み直さない | `ShareBookView`、`book-generation-access.test.ts` | share-ux（CPU 占有で 24 回連続成功）、負荷下の全テスト | 8a23e41, f2283c0 |
| RP-01〜06（P3 の続きの敵対的レビュー） | タブが Alt+←（戻る）などを横取りしない／行数制限付きの題名には auto-phrase を当てない／中身の幅で決まるボタンが長い 1 語で画面の外へ広がらない（360px で 449px → 328px）／文字を拡大してもミニ表紙の 1 行目が欠けない／タブのフォーカスの輪を内側に描く／「挿絵の生成中」のテストが握りつぶされた例外で成功しない | `ShelfCreateForm`、`globals.css`、`ShelfAccessibleList`、`book-generation-access.test.ts` | shelf-create-form、ja-phrase-wrap、shelf-mini-cover-title、book-generation-access ＋ Chromium での測定 | 93f5d21, 7cfd6a8, f2283c0 |

## 5. 未対応・保留事項

| 項目 | 保留の理由 | リスク | 暫定の回避策 | 次の一手 |
|---|---|---|---|---|
| Gemini の前払いクレジット | 2026-10-28 にユーザーが課金し、ローカルのキーで生成が完成することを確認済み | 本番のキーが別のプロジェクトなら、そちらの残高は未確認 | — | 本番キーのプロジェクトと残高を AI Studio で確認（ユーザー） |
| 実 Stripe（テストモード）での「戻る→再購入」 | 外部サービスの操作のため未承認 | モックと実 Stripe の差 | vitest のモックで状態遷移を証明済み | 承認があればテストカードで確認 |
| 非同期の決済手段（コンビニ払いなど） | コードは対応していない（`async_payment_succeeded` 未処理） | 有効だと、支払い済みでも本が作られない | — | Stripe ダッシュボードでカード以外が無効かを確認（ユーザー） |
| UX-19 の残り（回答の冪等性） | API 契約の変更（冪等キー）が要る | 応答だけ失われた再送で回答が重複（AR-08 で下書きからの再送は防止） | 下書きの重複は防止済み | 冪等キーを足す別 PR |
| UX-15（LP 3D の CLS・余白・WebGL 喪失、MemoryFlowScene の 320px） | 計測が中心で、今回の範囲では後回し | 表示の揺れ・切れ（操作は可能） | — | Performance パネルで計測してから直す |
| UX-16（未参照アセット約 20MB・未使用 CSS） | 削除は別 PR の方針 | 不要なファイルが公開配信される | — | 参照ゼロを示して `git rm` |
| UX-R06 の残り（`THREE.Clock` の非推奨警告） | react-three-fiber の内部（`clock: new THREE.Clock()`）が出している。npm の最新も導入済みの 9.8.2（2026-10-28 確認） | コンソールに警告が 1 行出るだけ | — | R3F が THREE.Timer に移った版が出たら更新する |
| AR-P3（二重送信防止の書き方の重複） | 動作は正しく、決済のボタンを含む 6 画面を触る整理のため | 保守性のみ | — | 共通フックへの集約を別 PR で |
| `seo.test.ts` の時間切れ（負荷時のみ） | CPU を 12 プロセスで占有したときだけ、`/shelf/new` のページの初回読み込み（18 秒）が 15 秒を超える。通常の全テストでは成功 | 重い作業と同時に全テストを回すと、まれに赤になる | 全テストは重い作業と同時に回さない | ページのモジュールを一度だけ読み込む形に直す |
| UX-R16（フォーカスの輪の色） | アプリ全体で同じ色（`--app-accent-soft` #f4e4da）を使う設計で、直すと多くの画面の見た目が変わる | 背景（#faf7f2）との差が約 1.15:1 で、キーボードで操作する人に今どこにいるかが見えにくい（WCAG 1.4.11 の 3:1 に届かない） | タブなどは選択に合わせて背景色が変わる | 輪の色を決めて、各規則をまとめて直す別 PR |
| RR-06（UNIQUE 以外の claim 失敗で残るシート決済） | 既存の問題で、回収 sweep の新設が要る | まれな一時エラーで、枠が消費されたまま pending に残る | 運用で該当行を確認 | 古い pending のシート決済を返金・枠返却する sweep を別 PR で |
| RR-10（棚ページの最新回答の取得） | 性能のみ・規模が小さい（読むのは「参加者 × 最大 7 問」の日時だけ。groupBy にすると問い合わせが 1 往復増える） | 参加人数に上限は無く、数百人規模の棚では表示が重くなる可能性 | — | 数百人規模の棚が出たら `groupBy` での集計に置き換え |
| RR3-05 の恒久策（返金審査の印） | 状態の追加は決済の契約の変更になる | 返金審査中の一部完成の本が削除されると、審査一覧（結合）から外れる | [ALERT][partial_refund_review_book_deleted] に決済 ID を残す | 審査中の印を Payment 側に持たせ、一覧のクエリを結合に頼らない形にする |
| RR3-07（初回購入とシート引換の同時進行） | 既存の競合。今回で狭まった | 課金→自動返金になるだけの決済。本番に webhook が無いと、成功ページの前に閉じた決済が処理されない | 部分ユニーク索引と LatestBookConflictError からの返金 | **本番の Stripe webhook を登録**（CLAUDE.md の既知の制限・リリース前提） |
| 共有 IP のレート制限 | PR #26（セキュリティ）の領域 | 会場 Wi-Fi で 429 | — | 上限の見直しを検討 |

## 6. 実行したコマンドと結果

失敗したものも含め、時系列で記す（詳細はキュー文書の「実行ログ」）。

| コマンド | 結果 |
|---|---|
| `npx tsc --noEmit`（変更のたび） | 毎回 0 エラー。最終コードでも 0 |
| `node node_modules/vitest/vitest.mjs run --maxWorkers=3`（全件・dev 停止中） | 基準値 158 ファイル・1346 本 → 途中 176 ファイルで法務ページのスナップショット 3 本が赤（クラス追加のみ。更新）→ **最終 177 ファイル・1505 本すべて緑** |
| `npm run build`（next build --webpack） | 3 回とも成功。最終は「Compiled successfully」。初回の警告は node_modules 内（Next・next-intl）のもののみ |
| `UX_SWEEP=audit … npx playwright test e2e/ux-sweep.spec.ts --workers=1`（183 画面） | 修正前: axe serious 183 画面・コンソールエラー 19 画面・24px 未満 177 画面 → 修正後: axe 99（隠れていた各ページのコントラスト）・エラー 0 → 最終: axe 9（LP のみ）・24px 未満 0・エラー 0・はみ出し 0 → UX-R13・R14 で LP も解消 |
| `npx playwright test --workers=1`（全 26 件・assert、1 回目） | 24 件成功・2 件失敗（shelf-comments: 環境の乱れの中でパネルが閉じた／UX スイープ desktop/ja: LP のカスタムプランの説明・参加ページの 500 1 件） |
| `npx playwright test e2e/shelf-comments.spec.ts`（単独） | 成功 |
| `npx playwright test --workers=1`（全 26 件・assert、2 回目・最終コード） | 22 件成功・1 件失敗（mobile/ja: `Page crashed`、同時に dev がメモリ不足で終了）・3 件未実行（直列） |
| `npx playwright test e2e/ux-sweep.spec.ts --grep "mobile / ja\|mobile / en\|narrow / ja\|narrow / en"`（dev 再起動後） | 4 件すべて成功 → **E2E 26 件すべてが最終コードで成功** |
| 実 AI 生成（承認済み、ライトプラン 1 冊、`/api/dev/simulate-payment`） | 10 秒で失敗。Gemini の 402 `RESOURCE_EXHAUSTED`（前払いクレジット切れ）。失敗画面を実物で確認し、テスト行は削除して 0 件を確認 |
| 実 AI 生成（2026-10-28、課金後。棚作成→参加→回答 4 件→完了→ローカル D1 に pending の決済 1 行→`/api/dev/simulate-payment`。Stripe は呼ばない） | **成功**。AI の質問 5 回、本「朝焼けのパンの香り」が 25 秒で完成（4/4 ページの挿絵・専用の表紙）。本・共有・3D の本棚・ライブラリ・`/generate` の転送をスクリーンショットで確認し、コンソールエラー 0・失敗リクエスト 0。費用は推定 約 $0.18（画像 5 枚 × $0.0336 ＋ テキスト約 8 回。単価: ai.google.dev/gemini-api/docs/pricing、2026-10-28 確認） |
| 敵対的レビュー（4 観点・29 エージェント → 修正の反証 → さらに反証） | CONFIRMED 14（重複除き 9）→ 4 → 2（+差分外の既存 3）。すべて再現テストを赤にしてから修正、保留は理由つき |
| コミット後の自動セキュリティレビュー | MEDIUM 1 件（SEC-01: シートの二重消費）。再現テストのうえ修正 |
| P3 の続き: 新しいテスト（赤を確認してから修正） | shelf-mini-cover-title 2 本・ja-phrase-wrap 3 本・shelf3d-shadows 1 本・shelf-create-form（タブ）1 本。すべて修正前に赤、修正後に緑 |
| P3 の続き: Chromium（Playwright）で静的なページを描いて測定 | ミニ表紙: 修正前は両端が 3px ずつ枠外、修正後は内側 11px。見出し・ボタンの折り返しは語の境界に。固定幅の箱では長い語のはみ出しは増えなかったが、中身の幅で決まる箱のはみ出しを測っておらず、レビューで判明して直した（RP-03） |
| P3 の続き: 全 vitest（通常の条件） | 1 回目 3 本失敗（出力未保存）→ 2〜4 回目は全件成功 → 修正後の最終 179 ファイル・1,512 本すべて成功 |
| P3 の続き: 負荷試験（node の空ループ 12〜16 個） | 共有ページの ↓ のテスト: 修正前 6 回中 1 回失敗 → 修正後 24 回連続成功。負荷下の全テスト: 修正前は book-generation-access 2 本が時間切れ → 修正後は seo.test 1 本だけ時間切れ |
| P3 の続き: 敵対的レビュー（新しいコンテキスト 1 体。1 回目は利用上限で中断し、解除後に再開） | CONFIRMED 2・PLAUSIBLE 2（今回の差分）＋既存 2。Chromium の測定とテストで 6 件とも事実と確認し、赤のテストのあとで修正（RP-01〜06） |
| P3 の続き: レビュー対応後のゲート | `npx tsc --noEmit` 0 エラー、全 vitest 180 ファイル・1,515 本すべて成功、`npm run build` 成功。ビルド後の CSS に修正した規則が入っていることを確認 |
