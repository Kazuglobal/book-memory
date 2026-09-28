# リリース前 修正キュー（2026-09-27）

元の所見は [assessment-2026-09-02.md](./assessment-2026-09-02.md) の未対応分と、2026-09-27 にユーザーから受けた指摘（本棚への導線、コメント表示名の AI 判定、回答期限の扱い）。

前提（ユーザー判断 2026-09-27）:
- 本番ドメインは未定。ステージングまで仕上げ、本番は保留にする。
- 旧 DB データはない（新規ローンチ）。
- 回答期限は目安として扱い、ブロックしない。

進め方: 上から順に 1 件ずつ「修正 → `/verify-change` で検証 → 緑ならコミット → この表を更新 → 次へ」。赤なら根因を直して再検証し、緑になるまで次へ進まない。
外部操作（staging デプロイ、secret、push、PR）の直前はユーザーに確認する。

状態: ⬜ 未着手 / 🔄 作業中 / ✅ 完了 / ⏸ 保留

| # | ID | 内容 | 状態 | コミット |
|---|---|---|---|---|
| 1 | C-1 | コメントの表示名も AI 判定する | ✅ | 8873169 |
| 2 | F-4+ | 完成した本・library・共有・join から「みんなの本棚」へ行ける | ✅ | 8a470f9 |
| 3 | A-8 | ShareLink の公開切り替えで 500 | ✅ | 23ebf96 |
| 4 | F-5 | 回答期限後の参加者へのやわらかい注記（ブロックしない） | ✅ | bd69d7a |
| 5 | F-6 | LP の見本をイメージだと明示する | ✅ | f5fee0b |
| 6 | F-7 | `/checkout/cancel` を安全網として記録する | ✅ | c3e4121 |
| 7 | PF | プリフライトの cron エラー文言 | ✅ | c3e4121 |
| 8 | E-1 | generation / share の e2e をローカル D1 のシードに移す | ✅ | aa55407 |
| 9 | E-2 | 決済前ファネル・まとめ払い・再生成失敗・マジックリンク・本棚導線の e2e | ✅ | cd2f25c |
| 10a | SEC | **（G で発見）** next の Critical RCE 勧告ほか依存の脆弱性 | ✅ | 2e3804f |
| 10 | G | 全ゲートと敵対的レビュー | ✅ | 348a6a8 |
| 10b-1 | R-SEC | 共有 API が匿名閲覧者に棚 URL を返し、参加リンク経由でまとめ払いシートに届く（AR-001 の拡大） | ✅（共有 API 側の isLatest/status も同時修正） | 1613600 |
| 10b-2 | R-SHELF | 本棚の判定を棚ページ（isLatest・status）にそろえる／「あなただけが見られます」の誤り | ✅ | f287c3f |
| 10b-3 | R-MOD | 表示名で拒否されたときの文言／本名の表示名を拒否しない／呼び出しの三項ネストを解消 | ✅ | 405aa51 |
| 10b-4 | R-A8 | 公開切り替えと自動公開の同時実行で index 違反 → 1 回だけ読み直す | ✅ | cc68098 |
| 10b-5 | R-SIMP | library の重複排除式、不要な `?? []` | ✅（`?? []` は 10b-2 で削除済み） | 0b1467d |
| 11 | S-1 | staging デプロイと partial 返金の実地確認 **【外部操作・要確認】** | ✅ | 869ddf0 |
| 11a | S-WH | **（S-1 で発見）** staging の Stripe に webhook エンドポイントが未登録 | ✅（staging 登録済み・本番は P に追加） | — |
| 12 | S-2 | staging スモーク（C-1 / F-4+ / A-8 / F-5） | ✅ | 869ddf0 |
| 13 | D | 診断報告・リリース証跡・運用文書の更新 | ✅ | 89d8a35 |
| 14 | P | 本番（ドメイン確定待ち） | ⏸ | |

---

## 1. C-1 コメントの表示名も AI 判定する
- 目的: 本文が無害でも、表示名に悪口を入れれば公開コメントに載ってしまう（`schemas.ts` は表示名の長さしか見ていない）。
- 対象: `src/app/api/share/[uuid]/comments/route.ts`、`src/lib/geminiText.ts`（`moderateShareComment`）、`src/lib/prompts.ts`（`buildCommentModerationPrompt`、ja/en は等価に保つ）、関連テスト。
- 完了条件:
  - 表示名と本文を 1 回の Gemini 呼び出しで判定する。
  - 表示名が否定的なら 400 `commentRejected`。
  - 表示名が空なら従来どおり「匿名」。
  - 追加した回帰テストを含め、全 vitest が緑。
- 検証結果（2026-09-27）:
  - tsc エラー 0。
  - 関連 2 ファイルは 46 passed。全 vitest は 137 ファイル / 1144 passed。
  - 表示名がないときのプロンプトは従来とバイト単位で同一（テストで固定）。
  - 表示名があるときは同じ 1 回の Gemini 呼び出しに「## 表示名」節を足す（ja/en は等価）。

## 2. F-4+ 「みんなの本棚」への導線
- 目的: 参加者が本を作ったあと、どの画面からも棚へ行けない。
- 対象: `src/app/book/[bookId]/page.tsx`、`src/app/library/page.tsx`、`src/app/api/share/[uuid]/route.ts`、`src/components/ShareBookView.tsx`、`src/app/join/[joinToken]/page.tsx`、型、messages（ja/en）。
- 完了条件:
  - 棚に並んでいる本のページに「みんなの本を見る」CTA が出る。
  - 棚に並んでいない本（審査落ち・非公開）には注記と棚リンクが出る。
  - 棚と関係ない本には何も出ない。
  - library・共有ページ・join ページに棚へのリンクが出る。
  - 単体テストが緑。
- 任意: 棚で「あなたの本」を示すバッジ。→ 見送り（Deviations 参照）。
- 実装:
  - `ShelfReturnLink`（新規）: 本のページ上部に CTA を出す。棚に並んでいない本には注記も出す。「並んでいる」は ShelfBook 行があり、最新の ShareLink が公開の場合。
  - `/library`: 「参加している本棚」を棚ごとに 1 つ表示する。
  - 共有 API: 棚に並んでいる本だけ `shelf { shareUuid, name }` を返す。共有ページは header にリンクを出す。
  - join ページ: 「みんなの本棚をのぞく」を出す。
  - 文言は ja/en。
- 検証結果（2026-09-27）:
  - tsc エラー 0。
  - 全 vitest は 138 ファイル / 1155 passed。追加テストは book ページ 4 分岐、ShelfReturnLink 3 件、共有ページ 2 件、共有 API、library（棚の重複排除）、join。

## 3. A-8 ShareLink の公開切り替えで 500
- 目的: 非公開リンクが残ったまま公開リンクが追加された本で PATCH を true にすると、部分ユニーク index に違反して 500 になる。
- 対象: `src/app/api/books/[bookId]/share/route.ts`（POST / PATCH）。
- 完了条件:
  - 公開にするときは最新 1 行だけを公開し、他の行は非公開にする。
  - 次の順序の回帰テストが 200 になる: A 非公開 → B 公開 → false → true。
- 実装:
  - `publishCanonicalShareLink` を追加した。既存の公開リンクがあればそれを使い（配布済みの URL を保つ）、なければ最新 1 行だけを公開にする。POST と PATCH(true) で共用し、PATCH(false) は従来どおり全行を非公開にする。
  - `/book` ページも「公開リンクを優先」して選ぶようにした。棚の表示判定と ShareDialog の状態を、API の選び方とそろえるため。
  - `d1Atomic.ts` の `INSERT OR IGNORE` は変更しない。非公開行と公開行が並ぶ状態自体は、上の選び方で無害になったため。
- 検証結果（2026-09-27）:
  - RED を先に確認した。index を再現するインメモリ店舗で 3 件が失敗。
  - 修正後、share ルートは 8 passed。
  - tsc エラー 0。
  - 全 vitest は 138 ファイル / 1159 passed。

## 4. F-5 回答期限後の注記
- 目的: 期限は目安として扱い、当日の追加参加を妨げない。
- 対象: `src/app/join/[joinToken]/page.tsx`、messages。
- 完了条件:
  - 期限を過ぎていれば「今からでも参加できます」という注記が出る。
  - フォームは有効なまま。
  - API は変更しない。
- 実装:
  - `src/lib/shelfDeadline.ts` の `isAnswerDeadlinePassed`: 期限日は UTC の日付として扱い、今日の日付は日本時間で数える。期限日の終わりまでは期限内。
  - join ページに注記（`role="note"`）を出す。文言は ja/en。
- 検証結果（2026-09-27）:
  - 境界テストを追加した（期限日の 00:00 と 23:59 JST、翌日 00:00 JST）。
  - join ページで、期限後に注記が出てフォームは有効なまま、期限前は注記なし、をテストした。
  - tsc エラー 0。
  - 全 vitest は 139 ファイル / 1164 passed。

## 5. F-6 LP の見本
- 目的: 「見本を読む」のリンク先は実データではないモック。誤認を避ける。
- 対象: `src/components/lp/omoide/copy.ts`、`Share.tsx`。
- 完了条件: CTA とナビの文言を「見本イメージ」にし、セクションに「イメージです」の注記を付ける（ja/en）。
- 実装: ヒーローの副 CTA を「見本イメージを見る / See a sample preview」に変えた。共有セクションに `sampleNote`（`role="note"`）を追加し、いいね・コメントがデモで保存も公開もされないことを明記した。ナビの「見本」はそのまま。
- 検証結果（2026-09-27）:
  - `lp-sample-note.test.tsx` を追加（3 件）。
  - tsc エラー 0。
  - 全 vitest は 140 ファイル / 1167 passed。

## 6. F-7 `/checkout/cancel`
- 判断: 各 Checkout の `cancel_url` は文脈ごとの戻り先（プラン選択 / 元の本 / 棚）を指しており、その方が UX がよい。ページは安全網として残す。コード変更はしない。
- 根拠:
  - `api/checkout/route.ts:190`: 再生成は `/book/{sourceBookId}` に戻る。
  - `api/checkout/route.ts:232`: 初回は `/plan-select/{interviewId}` に戻る。
  - `api/shelves/[shelfId]/pack/route.ts:91`: まとめ払いは `/shelf/{shareUuid}?pack=cancel` に戻る。
  - `/checkout/cancel` は `/library` と `/` へのリンクだけを持つ静的ページで、既存テスト `checkout-cancel-page.test.ts` がある。
- 検証結果: 仕様どおりのため Closed（2026-09-27）。

## 7. PF プリフライト文言
- 対象: `scripts/lib/cloudflare-release-readiness.mjs`。エラー文が「two approved schedules」のままだが、実際は 4 本。
- 実装: 期待する本数と各スケジュールを `EXPECTED_CRONS` から組み立てて表示する。
- 検証結果（2026-09-27）:
  - テストを追加した（cron が欠けたときの文言）。
  - `node scripts/check-cloudflare-release-readiness.mjs --tier staging --local-only` → `OK local-only release preflight passed`。
  - tsc エラー 0。
  - 全 vitest は 140 ファイル / 1168 passed。

## 8. E-1 スキップ中の e2e をローカル D1 に移す
- 目的: 今の e2e は `qa:book-data`（旧 Prisma DATABASE_URL 前提、共有リンクの期限 2026-12-31）に依存しており、常にスキップされている。
- 対象: `e2e/support/localD1.ts`、`e2e/generation.spec.ts`、`e2e/share.spec.ts`。
- 完了条件: `--workers=1` で、この 4 件が skip ではなく pass になる。
- 実装:
  - `localD1.ts` に `seedShelfWithBook` と `isLocalApp` を追加した。棚・インタビュー・本・ページ・ShelfBook・公開 ShareLink（期限 2099）を投入し、`cleanup` で削除する。
  - owner cookie は dev 専用の `GET /api/dev/simulate-payment?claim=` で取得する。テスト側では owner secret を知らなくてよい。
  - generation spec は「/generate → /book → 本棚 CTA → 棚に自分の本」までを通す（F-4+ の e2e を兼ねる）。
  - share spec は「公開本の閲覧 + 棚リンク」と「存在しない UUID」を確認する。
- 検証結果（2026-09-27）:
  - `E2E_BASE_URL=http://localhost:3100 npx playwright test e2e/generation.spec.ts e2e/share.spec.ts --workers=1` → **6 passed**（以前は 4 件が常に skip）。
  - 注意: ローカルの 3000 番は別プロジェクトの静的サーバーが使っていた。そのため omoide-ehon の dev は 3100 で起動した。

## 9. E-2 追加の e2e
- 対象: 決済前ファネル（Checkout 作成はモック）、まとめ払いの `?pack=success`、再生成失敗の戻り導線、マジックリンク redeem、本棚導線（F-4+）、期限後の注記（F-5）。
- 完了条件: 新しい spec が pass する。
- 実装（`e2e/release-flows.spec.ts`）:
  - 決済前ファネル: 絵柄 → プラン → `/api/checkout` のリクエスト内容。Stripe はモックし、`/checkout/cancel` に着く。
  - まとめ払い: `?pack=success` で「確認中」と購入ボタンの無効化を確認し、paid にすると「完了」に変わる。`?pack=cancel` も確認。
  - 生成失敗: 返金の文言と「マイライブラリへ」。
  - マジックリンク: `/recover` → dev ログのリンク → 確認 → `/library?recovered=1` → 本棚リンク（F-4+）。
  - join: 期限後の注記が出てフォームは有効なまま（F-5）、本棚リンク（F-4+）。
- 支えるコード:
  - dev 専用の claim ルートに `?interview=` と `?shelf=` を追加した。loopback の開発環境だけで動き、単体テストで本番は 404 を確認している。
  - `seedShelfWithBook` の拡張: 本なしのインタビュー、回答数、決済メール。
  - `insertShelfPack` と `setShelfPackStatus`。
  - `resetLocalRateLimits`: ローカル D1 の `RateLimitBucket` だけを消す。
- 検証結果（2026-09-27）:
  - 全 Playwright（`--workers=1`、`E2E_BASE_URL=http://localhost:3100`、`E2E_DEV_LOG=<dev ログ>`）は **15 passed / 0 skipped** で、2 回連続で緑。
  - 全 vitest は 140 ファイル / 1173 passed。tsc エラー 0。
  - 初回の全体実行では 3 件が失敗した。原因は本番どおりの per-IP 制限（棚作成は 10 分に 3 回、復旧は 10 分に 5 回）をテストが使い切ったことで、アプリの不具合ではない。棚は seed と claim に切り替え、制限の予算はテストごとにリセットするようにした。

## 10a. SEC 依存の脆弱性（G のゲートで発見、2026-09-27）
- 発見: `npm audit --omit=dev` は 10 件（critical 1 / high 6 / moderate 3）。2026-09-02 時点は high 3 件（prisma CLI の推移依存）だけだった。
  - **Critical**: `next` <16.3.3 の「Unauthenticated Remote Code Execution」ほかの勧告。`next` は Worker に載る実行時依存なので、リリースを阻害する。
  - High: `sharp` <0.35.4（libheif）と、それに依存する `miniflare` / `wrangler`。
  - Moderate: `qs`、`fflate`、`baseline-browser-mapping`。
- 対応:
  - `npm audit fix` は npm 自体のエラー（`Cannot read properties of null (reading 'edgesOut')`）で動かなかった。そのため範囲内で個別に上げた: `next` 16.3.0 → **16.3.6**、`wrangler` 4.120.1 → **4.141.0**（miniflare 5.20260925 / sharp 0.35.4）、`npm update qs fflate baseline-browser-mapping`。
  - `@opennextjs/cloudflare` 1.20.2 の peer（next >=16.2.11、wrangler ^4.86.0）を満たす。`prisma` と `@prisma/client` は 6.19.3 のまま揃っている。
- 残り: high 3 件（`prisma` CLI → `@prisma/config` → `deepmerge-ts`）。2026-09-02 に受容したビルド時ツールの推移依存で、Worker バンドルには載らない。修正は prisma のメジャー変更を伴うため、据え置く。
- 検証結果:
  - `prisma generate` 成功。tsc エラー 0。全 vitest は 140 ファイル / 1173 passed。
  - `build:worker:staging` / `build:worker:production` ともに `OpenNext build complete.`。
  - 本番ビルドの dev ルート（`simulate-payment/route.js`）には 404 分岐だけが残る。claim と決済の文字列は 0 件で、DCE を確認した。
  - 全 Playwright は Next 16.3.6 上で **15 passed / 0 skipped** を 2 回連続。
- e2e ハーネスの修正: Next 更新後の全体実行で 1 件だけ `wrangler d1 execute` が `internal error; reference = …` で落ちた。単独では 3/3 で通る。
  - 原因（PLAUSIBLE）: dev サーバーの workerd とテストの wrangler が同じローカル SQLite を同時に使ったことによるロック競合。wrangler は SQLITE_BUSY を不透明な internal error として返すため、コードまでは確認できない。
  - 対処: `executeLocalD1` で、その文言の場合だけ最大 4 回まで待って再試行する。他のエラー（SQL 誤り・制約違反）は即座に失敗させる。アプリのコードには触れていない。

## 10b. 敵対的レビューの指摘（2026-09-27、`ca348ba..HEAD`、27 エージェント）
- 結果: CONFIRMED 7 件 / PLAUSIBLE 8 件。以下にまとめて追番した。
- 10b-1 R-SEC（PLAUSIBLE → 採用・Medium）:
  - 問題: F-4+ で、認証なしの `GET /api/share/[uuid]` が棚の `shareUuid` を返すようになった。公開の棚ページは参加リンク（joinToken）を表示するので、本 1 冊の共有 URL から参加 → まとめ払いシートの消費へ届く。
  - AR-001 は「幹事が棚 URL の配布を絞る」前提で受容したリスクで、本の共有 URL は棚 URL より広く配られる。
  - 修正: 棚リンクは、本の持ち主か棚の幹事の cookie を持つ要求にだけ返す。
- 10b-2 R-SHELF（CONFIRMED 3 件）:
  - 問題 1: 再生成で審査落ちした旧版（isLatest=false）は ShelfBook が残る。そのため、本ページは「並んでいる」と判定し、共有 API は棚リンクを返すが、棚には並んでいない。
  - 問題 2: 棚から外された本や、共有だけ公開した本に「あなただけが見られます」と出るが、事実と異なる。
  - 修正: 判定に isLatest と status を加え、注記から誤った括弧書きを削除する。
- 10b-3 R-MOD:
  - CONFIRMED: 表示名が原因の拒否でも「コメントが拒否」としか伝わらない。
  - CONFIRMED（簡潔さ）: 呼び出しが三項演算子のネストになっている。
  - PLAUSIBLE: 本名の表示名が「個人情報の暴露」扱いで拒否されうる。
- 10b-4 R-A8（PLAUSIBLE）: `publishCanonicalShareLink` が読んでから書くため、自動公開と同時に走ると index 違反になりうる。
- 10b-5 R-SIMP（PLAUSIBLE）: library の 1 行に詰め込んだ式、不要なフォールバック。
- 対応しないもの:
  - CONFIRMED「表示名が空のとき、en でも『匿名』が保存される」: 既存の挙動で、今回の変更は同じ値の書き換えだけ。表示側でのロケール化はリリース後の改善とする。
  - PLAUSIBLE「dev claim ルートが Host ヘッダだけでローカルと判定する」: 既存の `?claim=` と同じ判定。本番ビルドでは DCE で消えることを確認済み（10a）。影響は開発機のローカル D1 に限られる。

## 10. G 全ゲートと敵対的レビュー
- 対象: typecheck / vitest / build:worker:staging / build:worker:production / npm audit / playwright。変更全体に対して `adversarial-review` を実行する。
- 完了条件: 全ゲートが緑。CONFIRMED の指摘は追番で修正済み。
- 検証結果（10b 修正後、2026-09-27）:
  - tsc エラー 0。全 vitest は 140 ファイル / 1177 passed。
  - `build:worker:staging` / `build:worker:production` ともに成功。
  - `npm audit --omit=dev`: critical 0 / high 3（受容済みの prisma CLI のみ）。
  - 敵対的レビュー: 27 エージェント。CONFIRMED 7 / PLAUSIBLE 8 → 10b-1〜5 で対応（対応しない 2 件は 10b に理由を記載）。
  - Playwright（ユーザーの許可を得て dev サーバーを再起動）: share spec を 10b-1 に合わせて「匿名には棚リンクなし／持ち主にはあり」に更新し、**16 passed / 0 skipped を 2 回連続**。
  - 途中で 1 件、まとめ払いの e2e で棚ページが server error になった。dev ログに miniflare の `D1_ERROR ... internal error` があり、10a で PLAUSIBLE とした「2 プロセスが同じローカル SQLite を使う競合」の証拠がアプリ側からも得られた。
    - 対処: テストはページを離れてから paid に更新し、戻って「完了」を確認する。
    - 3 秒ごとのポーリングそのものは、単体テスト `shelf-pack-return.test.tsx` で固定した（新規。refresh の回数、paid で完了表示、パラメータ消去、以後のポーリング停止）。
  - 全 vitest は 141 ファイル / 1178 passed（2 回連続）。
  - 注意（検証の記録）: Playwright 直後の全体実行で `book-generation-access.test.ts` の 1 件が 15 秒のタイムアウトで失敗した（今回は触っていないファイル）。
    - 単独実行では 1.5 秒で通る。これはファイル内で最初の `await import(status/route)`（生成の復旧・決済・Stripe・Gemini までの重い依存を初回に読み込む）で、他のテストは約 20ms。
    - 失敗時は dev サーバーが稼働中で、空きメモリは 0.9 GB だった。
    - dev サーバーを止めた全体実行では 2 回とも緑。2026-09-24 に記録した「名前を特定できない 1 回だけの失敗」も同じ原因の可能性が高い。
    - テストコードは変えていない（タイムアウト延長もしていない）。
    - 教訓: 全 vitest は dev サーバーや Playwright と同時に走らせない。

## 11. S-1 staging デプロイと partial 返金 【外部操作・要確認】
- 手順: `release:preflight:staging` → `deploy:staging` → `docs/operations/partial-refund-staging-check.md` の §1〜§7。
- 実施（2026-09-27、ユーザー承認済み）:
  - preflight: `RELEASE PREFLIGHT OK tier=staging`（D1 / R2 の実体、secret の名前、D1 マイグレーションの残りなし）。
  - デプロイ: `omoide-ehon-staging` をバージョン **`1f775bf4`** にした。戻す先は `5769f17b`。cron は 4 本。
  - HTTP スモーク:
    - `/` `/en` `/legal` `/legal/privacy` `/legal/terms` `/support` は 200。
    - `/api/internal/*` と `/API//internal/*` は 404、cron は無認証 401、`/qa/shelf-3d` と `/api/dev/simulate-payment` は 404。
    - CSP / HSTS / nosniff / frame / referrer / permissions ヘッダーあり。
  - 購入はすべて Stripe サンドボックス（4242）。Playwright の運転スクリプトで実行した（リポジトリ外）。
- 結果（partial 手順）:
| 手順 | 結果 |
|---|---|
| 基準（故障注入なし） | ライト購入 → `completed` / `paid`、ShelfBook と公開 ShareLink あり |
| §1 ライト（故障注入 `1`） | `partial` / **`refunded`**、`isLatest=1`、page 1 だけ `failed` |
| §2 スタンダード 6 ページ | 最初のチャンクで失敗、最後のチャンクは成功 → `partial` / **`refunded`** |
| §3 まとめ払い（2 席） | シート消費 → `partial`、¥0 決済は `refunded`、**`seatsUsed` は 0 に戻る**。同じインタビューで再び押すと既存の本 `/generate/<同じ bookId>` へ案内され、席と本は増えない |
| §4 作り直し | 新しい本は `failed` / `refunded`、元の本は `completed`・`isLatest=1` のまま |
| §5 返金上限 | 同じメールで 1〜3 件目は `refunded`、4 件目は **`paid` のまま保留**。ログに `[ALERT][partial_refund_limit] ... earlierPartialRefunds=3 limit=3 scope=payer` |
| §6 復旧メール | 返金済みの partial のメールで RecoveryToken が 0 → 1 件。未登録のメールも同じ応答。staging は本文を伏せるため、リンクの踏み込みはローカル e2e で確認済み |
| §7 後片付け | `STAGING_FORCE_IMAGE_FAILURE_PAGES` を削除（`secret list` で 0 件）→ 対照の購入は `completed` / `paid`、未完成ページ 0 |
- ログ: `[FAULT_INJECTION] forced image failure for pageIndex=1`、`[PARTIAL_REFUND] ... refund requested`、上の `[ALERT]` を Workers Logs（tail）で確認した。

## 11a. S-WH staging に Stripe webhook が未登録（S-1 で発見）
- 症状: まとめ払いが決済後も `pending` のままだった。tail では決済後 5 分間に `POST /api/webhooks/stripe` が 0 件。
- 根拠: Stripe CLI（test モード、同じアカウント globalbunny.jp）で `webhook_endpoints list` は空。`checkout.session.completed` のイベントはすべて `pending_webhooks=0`。
- 影響:
  - 絵本の決済は `/checkout/verify` の確認処理で完了するので動いていた。ただし、決済直後に購入者がブラウザを閉じると、生成は照合 cron（`0 4 * * 1`、週 1）まで始まらない可能性がある。
  - まとめ払いは webhook だけで反映されるので、永久に `pending` になる。
- 対応（ユーザー承認済み）:
  - test モードに `we_1UKG9kC4XG5f5gwPQqGKTUK7`（`…/api/webhooks/stripe`、`checkout.session.completed`）を作成した。
  - 署名シークレットは画面に出さずパイプで staging の `STRIPE_WEBHOOK_SECRET` に登録した。
  - 登録前のまとめ払いイベント 3 件を `stripe events resend` で再送 → 3 パックとも `paid`（署名検証 OK）。
- **本番**: 同じ登録が必要（live のエンドポイントと、その署名シークレットを本番の secret に）。14 番 P に追加する。

## 12. S-2 staging スモーク
- 対象: https://omoide-ehon-staging.globalbunny.workers.dev/ で次を確認する。
  - C-1: 否定的な本文や表示名が拒否され、あたたかいコメントは表示される。
  - F-4+ の導線。
  - A-8。
  - F-5。
- 検証結果（2026-09-27）:
  - C-1（staging）:
    - 悪口の表示名と無害な本文 → 400「コメントかお名前に…」。
    - 実名「佐藤花子」とあたたかい本文 → 200 で保存（10b-3）。
    - 残りの 2 ケースは、staging の Gemini 日次上限（`GEMINI_DAILY_CALL_LIMIT=100`）を当日の確認で使い切ったため 503（fail-closed で投稿されない。期待どおり）。
  - C-1（ローカル、同じモデルとプロンプト、4 ケース）:
    - 否定的な本文 → 400。
    - 悪口の表示名 → 400（名前を含む文言）。
    - 実名 → 200、ニックネーム → 200。
  - 注意（検証方法の誤り）: 最初の staging 投稿では、あたたかいコメントまで拒否された。
    - 原因は Git Bash から Windows の curl に日本語を引数で直接渡したことで、UTF-8 で届かず文字化けしていた（判定理由「文字化けしており…」を一時ログで確認。ログは戻し済み）。
    - UTF-8 ファイル（`--data-binary @file`）で送り直して正常を確認した。アプリの不具合ではない。
  - F-4+:
    - 持ち主の本ページに `/shelf/<棚>` の CTA（「並んでいません」の注記なし）。ライブラリに本棚へのリンク。
    - 共有 API は持ち主には `shelf` を返し、匿名には `null` を返す（10b-1）。
  - A-8: PATCH false → 共有は 403 → PATCH true は **200**（以前は 500 になりえた）→ 共有は 200。
  - F-5: staging の棚に期限を設定していないため、実機では確認していない。単体テストとローカル e2e（期限 2020-01-10 の棚）で確認済み。

## 13. D 文書更新
- 対象:
  - `assessment-2026-09-02.md`: 修正状況の節を追加する。
  - `external-release-evidence.md`: 09-23 以降のステージングを反映し、旧 DB なしのため移行の項目を N/A にする。
  - `cloudflare-data-migration.md`: 注記を追加する。
  - CLAUDE.md: 古い記述を直す。
- 実施（2026-09-27）:
  - `assessment-2026-09-02.md`: 「修正状況（2026-09-27）」の節を追加した（残りの所見の状態、今回見つけて直したもの、本番前の残り）。
  - `external-release-evidence.md`:
    - Cloudflare に staging の実績（09-23 / 09-27 のバージョン、preflight）を追記した。
    - データ移行は N/A（旧 DB なし）とした。
    - Stripe に webhook 未登録の発見と staging の登録を記録し、本番 live の登録を必須として明記した。
  - `cloudflare-data-migration.md`: 「今回は旧データなしで実施しない」の注記を追加した。
  - `partial-refund-staging-check.md`: 実施記録を追加した（webhook が前提、§6 の確認方法、Gemini 上限の注意）。
  - `CLAUDE.md`（リポジトリ外の親ディレクトリ）: Known Limitations に webhook は環境ごとに手動登録／旧データなし／この修正キューを追記した。マイグレーション 0003/0004 の適用状況を更新した。

## 14. P 本番 ⏸
ドメインが確定したら次を行う。
- **本番（live）の Stripe webhook エンドポイントを作成**し、署名シークレットを本番の `STRIPE_WEBHOOK_SECRET` に登録する（11a）。`stripe webhook_endpoints list --live` で確認し、まとめ払いを 1 件買って paid になるまで見る。
- `env.production.routes` にドメイン **`omoidana.com`** を設定する（2026-09-28 決定。サービス名も「おもいだな」に変更。[rename-omoidana-queue-2026-09-28.md](./rename-omoidana-queue-2026-09-28.md)）。
- 本番の secret を登録する。
- `db:migrate:production` を実行する。
- D1/R2 のバックアップと復元の演習を行う。
- `release:preflight:production --domain` を通す。
- Stripe の本番 webhook を設定し、replay を確認する。
- 利用規約の法務確認を受ける。

## Deviations
- 2026-09-27 #10a: キューの予定になかった依存更新を行った（next / wrangler ほか）。G の `npm audit` で Critical を発見したため。セキュリティ対応として、G より先に処理した。
- 2026-09-27 #10a: e2e ハーネスに、ローカル SQLite のロック競合に限った再試行を入れた（上記）。テストの skip やアサーションの緩和はしていない。
- 2026-09-27 #9: マジックリンクの e2e は dev サーバーのログからリンクを読む（`E2E_DEV_LOG` 未指定なら skip）。
  - 理由: ローカルの console メールドライバは本文をログに出す。一方、トークンの署名鍵はテストから読めない（`.env*` は読まない規則）。
- 2026-09-27 #2: 棚で自分の本を示す「あなたの本」バッジは見送った。
  - 理由: 3D 棚（HUD・レーン配置）とフォールバック一覧の両方に owner cookie 判定を通す必要があり、公開ページに所有判定を持ち込むのは影響範囲が大きい。
  - 導線（本 → 棚）は揃ったので、リリース後の改善とする。
