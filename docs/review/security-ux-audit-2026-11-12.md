# セキュリティ＋利用者目線 UI/UX 再点検（2026-11-12）

## 制作プロンプト（契約）

おもいだな（`omoide-ehon/`）を、攻撃者と、初めて使う幹事・参加者・閲覧者の両方の目で点検する。
再現できた不具合を、被害と影響の大きい順に、根因から直す。見た目のトーン（生成り・明朝・コーラル）と公開 API の契約は保つ。

**【完了条件】**
1. API 37 ルート × 「認可・同一オリジン・入力検証・レート制限」の対応表があり、各マスに根拠（行番号）がある。
2. 見つけた所見すべてに ID・優先度（P0〜P3）・再現手順・影響・原因・状態がある。
3. P0・P1 は全件修正し、同じ手順で再検証済み。P2 は修正済みか、保留の理由と次の手を記録。P3 は一覧に残す。
4. 修正ごとに、修正前に赤・修正後に緑のテスト（vitest か Playwright）がある。書けない場合は理由を記録。
5. `npx tsc --noEmit` 0 エラー、全 vitest 緑、`npm run build` 成功、`npm audit` の結果を記録。
6. 画面の修正は、320/390/1440px × 日英で、横はみ出し・重なり・欠けがなく、キーボードで操作できることを実画面で確認。
7. 新しいコンテキストの敵対的レビューで CONFIRMED が 0 件になるまで直す（最大 3 往復）。

**【禁止手段】** テストの skip・only・削除、タイムアウト延長での隠蔽、catch の握りつぶし、表示を隠すだけ・クライアント側だけで権限を止める修正、公開 API の破壊的変更、`git add -A` やディレクトリ単位の add、`--no-verify`、`.env*` を読むこと、ライブキーでの決済、`AGENTS.md`・`CLAUDE.md`・`docs/prompts/sns-*.md` のコミット、AI 署名。

**【停止条件】** push・PR・デプロイ・本番や課金に触れる操作の直前／既存の所有権 Cookie を無効にする変更、DB スキーマ・依存の変更／実 AI 生成・実 Stripe の呼び出し／同じテストが根因の修正を 3 回試しても赤のまま。

## 範囲と環境

- ブランチ: `fix/security-ux-audit-2026-11-12`。起点は `fix/ux-audit-p3-2026-10-28`（`7dad385`）。
- 起点の事情: PR #27（UX 総点検）は 11/05 に `main`（`d3911e2`）へ入った。その続きの P3（6 コミット）は PR #28 で `fix/ux-audit-2026-10-27` に入ったが、**`main` にはまだ入っていない**。`git diff origin/main HEAD` は P3 の 12 ファイルだけなので、このブランチは「最新の main ＋ P3」と同じ内容。
- 前回までの点検: セキュリティは PR #26（10/25）、UX は `ux-audit-2026-10-27.md`。UX 総点検はセキュリティを対象外にしていたので、その後の 49 コミット（決済・所有権を含む）を今回読み直した。
- 実 AI 生成・実 Stripe は呼んでいない。

## キュー

状態: 未着手 / 進行中 / 完了 / 保留。

| ID | P | 分類 | 内容（再現 → 影響 → 原因） | 主な対象 | テスト | 状態 | コミット |
|---|---|---|---|---|---|---|---|
| SUX-01 | P1 | 動作・データ | **回答が二重に保存される。** 回答を送る → サーバーは回答を保存したあと、次の質問の生成（Gemini）で失敗して 500/503 を返す → 画面はエラーと入力済みの文面を残す → もう一度送ると、同じ回答が次の番号で保存される（失敗のたびに 1 件増える）。応答だけ届かなかった再送でも同じ。絵本の元になる回答に同じ文が並び、質問数の数え方（`floor((n+1)/2)`）もずれる。失敗のあと再読み込みすると、最後が自分の回答のまま入力欄だけが出て、答える質問が無い。原因: `turns` の POST が「保存済みで質問がまだの回答」を見ずに、常に `turns.length` へ新しい回答を作る。 | `api/interviews/[interviewId]/turns/route.ts`、`InterviewChat.tsx`、`messages/*/interview.json`・`errors.json`、`globals.css` | `interview-turn-retry`（9 本）、`interview-chat-retry`（3 本）、e2e `retry-and-recovery` | 完了 | 48bd7b3, 33ab3ed |
| SUX-02 | P2 | 導線 | **復元メールのリンクで JSON が出る。** 復元メールのリンクを開いたときにレート制限（10 分 5 回。メール送信・リンク・復元ボタンで同じ枠）に当たると、画面ではなく `{"success":false,…}` が表示される。復元ボタンで当たると「リンクが無効か期限切れ」と案内されるが、リンクは有効なまま。原因: `GET /api/books/recover` が 429 を JSON で返し、`redeem` が `error=invalid` へ送る。 | `api/books/recover/route.ts`、`recover/redeem/route.ts`、`recover/page.tsx`、`messages/*/recover.json` | `book-recovery-busy`（2 本）、e2e `retry-and-recovery` | 完了 | 880f271 |
| SUX-03 | P1 | 導線 | **決済完了ページが、直らない状態でも「待つか再読み込み」と案内する。** (a) 支払い済みだが、このブラウザに購入者の印が無い（別のブラウザ・端末で開いた、Cookie を消した）とき、サーバーは `status: "paid"` だけを返して本の ID を伏せる。画面はこれを「決済は完了、準備に時間がかかっています。再読み込みを」と表示し、何度読み込んでも同じ。入口は復元メールだが、そのリンクが無い。(b) 知らないセッション（404）でも「決済は完了しています」と表示する。(c) 一時的な 429・5xx（JSON）で、確認をやめてエラー画面にする（HTML の 5xx は再試行するのに、JSON の 5xx はしない）。原因: `CheckoutSuccessClient` が `success:false` と「paid で bookId 無し」をすべて `error` にまとめている。 | `checkout/success/CheckoutSuccessClient.tsx`、`messages/*/checkout.json` | `checkout-success-outcomes`（3 本）、e2e `retry-and-recovery` | 完了 | f12b881, 7dd3899 |
| SUX-04 | P3 | 堅牢性 | **壊れた Cookie が 1 つあると所有者の確認が例外になる。** `discount=100%` のように `%` の後ろが不正な Cookie がサイトにあると、`decodeURIComponent` が例外を投げ、`GET /api/books` などが 500 になる。本人のブラウザでしか起きず、他人の権限には影響しない。原因: 3 つの所有権モジュールが、Cookie の値をそのまま `decodeURIComponent` に渡す。 | `lib/cookieHeader.ts`（新規）、`bookOwnership.ts`、`interviewOwnership.ts`、`shelfOwnership.ts` | `cookie-decode`（3 本） | 完了 | 55d607e |
| SUX-05 | P2 | a11y | **フォーカスの輪が見えない（UX-R16 の持ち越し）。** 本棚作成の送信ボタン・作成後のタブと各ボタン・管理リンク・`.btn-primary` などの輪が `--app-accent-soft`（#f4e4da）で、生成りの背景に対して約 1.15:1。キーボードで操作する人は、いまどのボタンにいるか分からない（WCAG 1.4.11 は 3:1）。入力欄は枠線がコーラルに変わるので対象外。 | `globals.css`（`--app-focus-ring` を新設） | `focus-ring-contrast`（3 本）、e2e `retry-and-recovery` | 完了 | b1e27bf |
| SUX-06 | P3 | a11y | **敵対的レビューの指摘（CONFIRMED）。**「次の質問を受け取る」で質問が届くとボタンが消え、フォーカスがページの先頭に落ちる（SUX-01 で足した操作）。 | `InterviewChat.tsx` | `interview-chat-retry`（フォーカスの確認を追加。修正前に赤） | 完了 | 33ab3ed |
| SUX-07 | P2 | 決済・導線 | **既存の問題（レビューの指摘、PLAUSIBLE。今回の差分より前）。** 決済完了ページの最初の確認で、サーバーは購入者の印（`ownerClaimToken`）を消してから所有者 Cookie つきの応答を返す。この応答がブラウザに届かないと（戻った直後に閉じた・回線が切れた）、同じブラウザで開き直しても本の ID が返らない（`checkout/verify/route.ts:151, 161〜164, 185〜190`）。入口は復元メールだけになる。 | `api/checkout/verify/route.ts` | — | 保留（決済の所有権の受け渡しを変える修正で、リスク「高」。別タスク。今回は案内文を、どの場合にも当てはまる「復元」だけにした: 7dd3899） | |

## セキュリティ点検の結果（読んだ範囲）

**悪用できる認可漏れ・情報漏れは見つからなかった。** 根拠は下の対応表。横断の確認:

- **所有者の確認**: 本・インタビュー・棚の書き込みと非公開の読み取りは、すべて HMAC 署名つきの httpOnly Cookie（`ownershipSigning.ts`、定数時間比較）で確かめている。棚は `shelf:` の接頭辞で本のトークンと分けてある。所有者でない場合は 404 で、存在の有無を漏らさない。
- **CSRF**: 状態を変える全ルートが `assertSameOriginRequest`（Origin → Referer の順、本番は設定済みの URL と完全一致）を通る。例外は署名で守る Stripe webhook と、Bearer で守る cron・内部ルート。
- **入力**: パスの ID は CUID／UUID の正規表現で先に弾く。本文は長さの上限か zod（`schemas.ts`）。
- **応答に出す項目**: `toBookResponse`（`bookResponse.ts:83`）は列を選んで返し、`ownerTokenSalt`・保存キー・`interviewId` を出さない。インタビューの GET は `ownerTokenSalt` と `previewStorageKey` を消してから返す。
- **決済**: 金額・プラン・ページ数はサーバーで計算し、webhook と verify の両方で Stripe のセッションと照合する（`assertPaymentMatchesStripeSession`）。本の ID は、購入者の印（決済開始時の Cookie か、元の所有者 Cookie）があるときだけ返す。新しく入った `pendingCheckout.ts` は、Stripe が「期限切れ」と答えたときだけ新しいセッションを作り、読めないときは拒否する。再開（resume）で Cookie を出し直すのは、所有者の確認のあと（`checkout/route.ts:241, 339` → `:93`）。
- **復元**: トークンは HMAC 署名・30 分・1 回限り（`RecoveryToken.consumedAt` の条件つき更新）。メールが見つからなくても同じ応答で、購入者の有無を漏らさない。幹事のまとめ払いは復元の対象外（参加者の本を幹事に渡さない）。
- **リダイレクト先**: `getBaseUrl` は開発以外では `NEXT_PUBLIC_BASE_URL` が必須で、Host ヘッダーから作らない（`appConfig.ts:361`）。
- **ヘッダー**: 本番は nonce つき CSP（`unsafe-inline` なし、`strict-dynamic`）、HSTS、`frame-ancestors 'none'`、`nosniff`。アプリに `dangerouslySetInnerHTML` は無い。
- **開発用の入口**: `/api/dev/simulate-payment` は `NODE_ENV=development` かつループバックのときだけ動く。`/api/internal/*` と旧静的画像は Worker と middleware が 404 にする。
- **レート制限**: D1 → 共有ストア → 本番では失敗時に拒否。クライアントの識別は、配置先が上書きするヘッダー 1 つだけを信じる。

### ルート対応表

行番号は各ファイルの中の位置。「同一オリジン」は `assertSameOriginRequest`、「—」はその確認が要らない理由を備考に書いた。

| ルート | メソッド | 認可 | 同一オリジン | 入力検証 | レート制限 | 備考 |
|---|---|---|---|---|---|---|
| `books` | POST | 常に 403（:9） | — | — | — | 生成は決済経由のみ |
| `books` | GET | 署名 Cookie を持つ本だけ（:23） | —（GET） | — | なし | 自分の Cookie の本しか返さない |
| `books/[bookId]` | GET | 所有者（:50） | :26 | CUID（:29） | なし | 失敗した本は 404 |
| `books/[bookId]` | PATCH | 所有者（:97） | :76 | CUID（:79）、zod（:118） | 公開審査は本ごと（`bookPublication`） | |
| `books/[bookId]` | DELETE | 所有者（:165） | :144 | CUID（:147） | なし | 作成中・再生成中は 409 |
| `books/[bookId]/cover` | GET | 所有者 または 公開中の共有（:69） | —（GET） | CUID（:43）、保存キーが本のものか（:86） | なし（所見なし。下の「評価して見送ったもの」） | `no-store` |
| `books/[bookId]/pages/[pageId]` | PATCH | 所有者（:53） | :24 | CUID（:27）、zod（:67） | 同上（`bookPublication`） | |
| `books/[bookId]/pages/[pageId]/image` | GET | 所有者 または 公開中の共有（:64） | —（GET） | CUID（:30）、保存キーの照合（:55） | なし（同上） | `no-store` |
| `books/[bookId]/share` | POST / PATCH | 所有者（:43 / :107） | :22 / :75 | CUID（:25 / :78）、boolean（:88） | 公開審査は本ごと | |
| `books/[bookId]/status` | GET | 所有者（:45） | —（GET） | CUID（:21） | なし | 所有者だけが回収を起こせる |
| `books/recover` | POST | 不要（メール宛てにだけ送る） | :55 | メール形式・長さ（:79） | :58 | 見つからなくても同じ応答 |
| `books/recover` | GET | 署名つきトークン（:135） | —（メールのリンク） | トークン | :125 | SUX-02 |
| `books/recover/redeem` | POST | 署名つき・1 回限りのトークン（:45, :54） | :32 | トークン | :35 | SUX-02 |
| `checkout` | POST | 所有者（本 :241／インタビュー :339） | :146 | `validateCheckoutRequest`（:162） | :149 | 金額はサーバーで計算 |
| `checkout/verify` | GET | 本の ID は購入者の印があるときだけ（:144〜:166） | —（GET） | `session_id` の有無（:97） | :104 | SUX-03 は画面側 |
| `cron/generation-watchdog` | GET / POST | Bearer `CRON_SECRET`（:12） | —（機械） | — | — | 本番で未設定なら拒否 |
| `cron/redact-emails` | GET / POST | Bearer（:11） | — | — | — | |
| `cron/refund-sweep` | GET / POST | Bearer（:12） | — | — | — | |
| `cron/stripe-reconcile` | GET / POST | Bearer（:12） | — | — | — | |
| `dev/simulate-payment` | POST / GET | 開発＋ループバックのみ（:32 / :138） | :36 | CUID | — | それ以外は 404 |
| `internal/book-generation` | POST | Bearer（:21）＋ Worker が公開側を 404 | — | 決済と本の対応（:42〜:46） | — | P3 の所見（下） |
| `interviews` | POST | 不要（新規作成） | :29 | 名前の長さ、UUID（:74） | :32 | |
| `interviews/[interviewId]` | GET / PATCH | 所有者（:45 / :106） | :21 / :84 | CUID（:24 / :87） | なし | 完了は 3 問以上 |
| `interviews/[interviewId]/preview` | POST | 所有者（:76） | :33 | CUID（:36）、絵柄 | :53 ＋ 1 件 1 回 | |
| `interviews/[interviewId]/preview/image` | GET | 所有者（:40） | —（GET） | CUID（:21）、保存キーの照合 | なし | `no-store` |
| `interviews/[interviewId]/turns` | POST | 所有者（:84） | :29 | CUID（:32）、500 字 | :61 | SUX-01 |
| `interviews/[interviewId]/turns` | GET | 所有者（:262） | —（GET） | CUID（:243） | なし | |
| `share/[uuid]` | GET | 公開中・期限内だけ | —（GET） | UUID（:109） | :116 | 棚への戻り先は所有者・幹事だけ（:98） |
| `share/[uuid]/comments` | POST | 公開中の共有（:53） | :23 | UUID（:27）、zod（:34）、AI 審査 | :42 | |
| `share/[uuid]/comments/[commentId]` | DELETE | 本の所有者か棚の幹事（:40） | :19 | UUID・CUID（:29） | なし | 本の ID で範囲を絞る |
| `share/[uuid]/engagement` | GET | 公開中の共有（:52） | —（GET） | UUID（:23）、zod（:30） | :41 | 閲覧者 ID は HMAC で保存 |
| `share/[uuid]/like` | PUT | 公開中の共有（:52） | :22 | UUID（:26）、zod（:33） | :41 | |
| `share/[uuid]/report` | POST | 公開中の共有（:57） | :28 | UUID（:32）、500 字 | :39 | 理由は JSON 文字列でログへ |
| `share/shelf/[uuid]` | GET | 公開中の本だけ返す | —（GET） | UUID（:19） | :26 | |
| `shelf-packs/redeem` | POST | インタビューの所有者（:177） | :132 | CUID（:151）、絵柄 | :135 | 1 参加者 1 枠 |
| `shelves` | POST | 不要（新規作成） | :25 | 名前・説明の長さ、日付 | :28 | |
| `shelves/[shelfId]` | PATCH / DELETE | 幹事（:44） | :58 / :204 | CUID（:35）、各項目 | なし | 支払い済みパックがあれば削除不可 |
| `shelves/[shelfId]/books/[bookId]` | DELETE | 幹事（:39） | :24 | CUID（:27） | なし | 棚からの除外だけ |
| `shelves/[shelfId]/pack` | POST | 幹事（:56） | :30 | CUID（:44）、`validateShelfPackPurchase` | :33 | |
| `shelves/engagement` | POST | 不要（計測） | :38 | 種別、UUID（:70）、制御文字の除去 | :41 | |
| `shelves/join/[joinToken]` | GET | 参加トークンの持ち主 | —（GET） | UUID（:29） | :17 | 名前と ID だけ返す |
| `webhooks/stripe` | POST | Stripe の署名（:45） | —（署名） | 決済行とセッションの照合 | — | |

### 評価して見送ったもの（理由つき）

| 項目 | 判断 |
|---|---|
| 画像・表紙の GET にレート制限が無い | 見送り。取れるのは所有者か、公開中の共有がある本の画像だけで、共有ページ本体には 10 分 300 回の制限がある。本 1 冊は最大 31 枚で、棚の 3D 表示が 1 画面で数十枚を同時に読むため、IP 単位の制限は会場 Wi-Fi の正規の閲覧を止める危険のほうが大きい。大量取得が問題になったら、Cloudflare のレート制限ルール（配信の手前）で絞る。 |
| `internal/book-generation` が `body.job` の形を確かめない（:26） | P3・記録のみ。到達できるのは `CRON_SECRET` を持つ Worker のキュー配信だけで、公開側は Worker が 404 にする。処理の中で決済と本の対応を確かめている（:42〜:46）。 |
| `/recover/confirm?token=…` に復元トークンが URL で残る | 問題なし。トークンは 1 回限り・30 分。ページは外部のリソースを読まず（CSP は `self` のみ）、他サイトへは `strict-origin-when-cross-origin` でオリジンしか渡らない。 |
| `checkout/verify` の英語の固定文（`session_id is required` など） | 問題なし。画面はこの文を表示しない（状態だけを見る）。 |
| 開発用ルートが Host ヘッダーで `localhost` を名乗れば通る | P3・記録のみ。`NODE_ENV=development` のときだけで、本番・ステージングのビルドでは常に 404。 |
| コメントの表示名の既定値「匿名」が英語でも日本語で保存される（`comments/route.ts:93`） | P3・記録のみ。表示だけの問題。 |

## 実行ログ

- **0 土台**: `git fetch origin`。`main` は `d3911e2`（PR #27 のマージ）、P3 の 6 コミットは `main` に無い。`git diff --stat origin/main HEAD` は 12 ファイル（P3 の分）だけ。`fix/security-ux-audit-2026-11-12` を作成。
- **依存関係**: `npm ci` 成功（exit 0）。`npx prisma generate` のあと `npx tsc --noEmit` は 0 エラー（generate 前は Prisma の型が無く多数のエラー）。
- **赤の確認**: 修正を `git stash` で退避して新しい 6 ファイルを実行 → 23 本中 20 本が失敗（残る 3 本は、通常の送信・`turnIndex` なしの通常の送信・デコード関数そのものの確認で、修正前から通るのが正しい）。`git stash pop` で戻して実行 → 22 本成功・1 本失敗。失敗は決済完了ページの再試行のテストで、モックの `useRouter` が描画のたびに新しいオブジェクトを返し、確認の処理が描画ごとにやり直されていた（テスト側の問題。実物のルーターは同じオブジェクト）。モックを 1 つのオブジェクトに直して 23 本すべて成功。
- **全 vitest（`--maxWorkers=3`）**: 186 ファイル・1,538 本すべて成功（49.5 秒）。前回の最終値 180 ファイル・1,515 本 ＋ 今回の 6 ファイル・23 本。
- **`npm audit`**: 14 件（high 4・moderate 10）。10/04 は 0 件だったので、その後に公表されたもの。内訳と判断は下の「依存の警告」。
- **`npm run build` 1 回目**: 失敗。`next/font` が Google Fonts（Zen Kaku Gothic New、Zen Old Mincho）を取得できず `connect ETIMEDOUT`。コードのエラーではない（同じ時刻に `curl` でも 1 回 10 秒かかっていた）。
- **コミット**: 所見ごとに 5 本（48bd7b3・f12b881・880f271・b1e27bf・55d607e）。`globals.css` は 2 件にまたがるので、差分の塊を分けて入れた。
- **敵対的レビュー（新しいコンテキストの code-reviewer 1 体、読み取り専用、正しさ・セキュリティ・回帰）**: 指摘 2 件（Important 0／Nit 1・CONFIRMED／Pre-existing 1・PLAUSIBLE）。反証を試みて否定できた点として、`turnIndex` に負数・巨大な値・小数・assistant のターンを入れても他のデータに届かないこと、完了済みのインタビューを書き換えられないこと、デコードできない Cookie が署名と一致しないこと、転送先がオープンリダイレクトにならないことなどが報告された。Nit は赤のテストを足してから直した（SUX-06）。Pre-existing は SUX-07 として記録し、案内文だけ直した。CONFIRMED の残りは 0 件。
- **レビュー対応後**: 関連 vitest 成功、`npx tsc --noEmit` 0 エラー。
- **`npm run build` 2・3 回目**: どちらも同じ失敗。根因を調べた: 日本語の書体は 1 書体あたり 366 個のファイルに分かれていて、`next/font` はそれを同時に取りに行く。同じ取得を node で再現すると、この日の回線では 366 個中 0 個成功（`UND_ERR_CONNECT_TIMEOUT`・`ECONNRESET`）。1 個ずつなら 0.4 秒で取れる。コードではなく回線（同時接続）の問題。
- **`npm run build` 4 回目（フォントの取得だけ差し替え）**: Next.js が用意している `NEXT_FONT_GOOGLE_MOCKED_RESPONSES` で、Google Fonts の応答を手元の代用品に差し替えて実行 → **成功**（`✓ Compiled successfully in 9.8s`、全ルートの生成まで完了）。`node scripts/check-private-assets.mjs` も成功（この PC の npm は `ignore-scripts=true` で prebuild が走らないため、別に実行）。**本物のフォントを取得するビルドは、この日は確認できていない。**
- **実画面（dev、`next dev --webpack -p 3100`、ローカル D1）**: 新しい `e2e/retry-and-recovery.spec.ts` を 320・390・1440px × 日英の 6 文脈で実行。1 回目は 24 本中 10 本が失敗したが、すべてテスト側の思い込み（英語のリンク文言、本棚作成ボタンは名前と同意が入るまで無効、ページの準備が整う前のキー入力）で、画面は意図どおりだった。直して **24 本すべて成功**（横はみ出し 0、再試行ボタンの高さ 44px 以上、フォーカスが回答欄へ移る、輪の色 rgb(162, 85, 47)・3px）。スクリーンショットは `scratch/audit-2026-11-12/screens/`（24 枚）で、4 画面を目で確かめた。
  - 復元ページの開発用バッジに「1 Issue」と出た件: Playwright がスクリーンショットの間だけ入力欄に足す `caret-color: transparent` による hydration の警告で、撮影なしで開くとコンソールのエラー・警告は 0 件。アプリの不具合ではない。
- **E2E 全 spec（dev 3100、`--workers=1`、`UX_SWEEP=assert`、`E2E_DEV_LOG` つき）**: **50 本すべて成功**（15.5 分）。既存 26 本（UX 自動点検 183 画面・axe つきを含む）＋ 新しい 24 本。新しい spec は 5a44c73 でコミット。
- **最終ゲート（dev 停止後）**: 全 vitest 186 ファイル・1,538 本すべて成功（56.8 秒。結果は `scratch/audit-2026-11-12/vitest-final.json`）、`npx tsc --noEmit` 0 エラー。

## 人間に渡すもの

- **Risk**: 中。回答の保存（SUX-01）は利用者の入力を扱い、所有権の Cookie の読み取り（SUX-04）は認可の入口にある。どちらも判定を緩める変更ではなく、新しいコンテキストのレビューで反証できなかった。決済の金額・状態の扱いと DB スキーマは変えていない。チェックが見逃しうるもの: 実 AI を通した回答の送り直し（Gemini の実際の失敗の出方）、実機の Safari・LINE 内ブラウザ、スクリーンリーダーの読み上げ、本物のフォントを取得するビルド。
- **How to revert**: 所見ごとのコミットなので、`git revert <コミット>` で 1 件ずつ戻せる（SUX-01 は 48bd7b3 と 33ab3ed、SUX-03 は f12b881 と 7dd3899）。スキーマとデータの変更は無い。
- **人が決めること**: (1) push と PR（P3 の 6 コミットが `main` に未反映なので、この枝を `main` へ出すと P3 も一緒に入る）。(2) 依存の更新（`npm audit fix`。lockfile の変更）。(3) SUX-07（決済完了ページの印の受け渡し）を直すかどうか。

## 依存の警告（`npm audit`、2026-11-12）

依存の更新は停止条件（ユーザーに確認）なので、今回は記録だけ。

| パッケージ | 重大度 | 本番で動くか | 内容と判断 |
|---|---|---|---|
| `zod`（4.3.6、直接） | high | 動く | 上限つきの配列などを検証するときにメモリを使い切る。アプリで配列を検証するのは `schemas.ts:29` の 1 か所（Gemini が返すページの配列）だけで、利用者のリクエストは文字列と真偽値しか検証しない。影響は小さい。`^4.3.6` の範囲内（4.6.6）で直るので、lockfile の更新だけで済む。 |
| `undici`・`miniflare`・`wrangler` | high / moderate | 動かない（ローカルの Workers 実行とデプロイの道具） | `npm audit fix` で直る。 |
| `body-parser`・`qs` | high / moderate | 動かない（開発用の道具の依存） | 同上。 |
| `happy-dom`（直接、開発用） | high | 動かない（テストの DOM） | テストは自分のコードしか読まない。`npm audit fix` で直る。 |
| `vitest`・`@vitest/mocker` | moderate | 動かない | 同上。 |
| `@opennextjs/cloudflare`・`@opennextjs/aws`・`@node-minify/core`・`glob`・`minimatch` | moderate | ビルド時だけ | 直すには `@opennextjs/cloudflare` を 0.3.0 へ下げる提案しか出ない（実質的に直せない）。上流の更新待ち。 |

## Deviations（計画からの逸脱）

- **D-1 依存関係が無かった**: `node_modules` が丸ごと無く、最初の型チェックと全テストは「ファイルが無い」で終わっていた（基準値にならない）。lockfile どおりに `npm ci` で入れ直した。依存の版は変えていない。ディスクの書き込みが遅く（容量の集計だけで 2 分超）、インストールに長くかかったため、その間に読むだけの点検と、修正・再現テストの下書きを先に進めた。
- **D-3 ビルドの確認方法**: 回線の事情で本物のフォントを取得できず、フォントの応答だけを代用品に差し替えてビルドした。アプリのコード（型・ルート・ページの生成）は確かめられたが、フォントの取得そのものは確かめていない。フォントの設定（`layout.tsx`）は今回変えていない。
- **D-4 実 AI を呼ばない実画面の確認**: 次の質問は Gemini が作るので、E2E では回答の POST をブラウザ側で差し替えた（画面の動きの確認）。サーバーの処理は vitest（prisma と Gemini をモック）で確かめた。実 AI・ローカル D1 を通した 1 本の通し確認はしていない。
- **D-5 範囲に足したもの**: SUX-04（Cookie のデコード）と SUX-06 は計画の候補に無かったが、読んでいて見つけた／レビューで出たので直した。計画の候補のうち、UX-19 の残り（回答の冪等性）は SUX-01 で解消した。UX-15（LP 3D の計測）は今回手を付けていない。
- **D-2 赤の確認の順序**: 上の事情で、テストを実行できる前に修正を書いた。赤の確認は、修正を一時的に退避（`git stash`）した状態でテストを回して取る。

## デプロイの記録（2026-11-13）

- **PR #29 を `main` にマージ**（6411e30）。マージ前に、ユーザー名義の追加コミット 3216353（Codex の自動レビューの指摘への対応）を読み、PR の先頭で `tsc` 0 エラー・全 vitest 1,542 本成功を確かめた。
- **ステージングへの最初のデプロイ（版 543bfb94）は失敗**: 全ページが 500（error code 1101）。`wrangler tail` の例外は `Unexpected loadManifest(/.next/server/preview-props.json) call!`。約 8 分後に `wrangler rollback` で 10/04 の版（1f1ceddb）へ戻して復旧。本番は Worker が未作成のため影響なし。
  - 原因: 10/25 の 3245fba（PR #26）で Next を 16.3.6 → 16.4.2 に上げたが、`@opennextjs/cloudflare` は 1.20.2 のままだった。10/04 以降 Workers へのデプロイが無く、気づかれていなかった。今回の修正とは無関係。
  - 見逃した理由: ビルド・事前点検・成果物の検査は通っていた。Worker を実際に動かす確認をせずに切り替えた。
- **修正（ブランチ `chore/opennext-next-upgrade-2026-11-13`、051a902）**: Next 16.4.6、`@opennextjs/cloudflare` 1.20.17、wrangler 4.161.0、zod 4.6.7。OpenNext 1.20.17 が求める `html_handling: "none"`・`not_found_handling: "none"` を `wrangler.jsonc` の 3 環境に追加。`tsc` 0 エラー、全 vitest 186 ファイル・1,542 本成功。
- **2 回目のデプロイ（版 2a1d6c9b）**: トラフィックを向けない版として上げ、その版の URL で 18 経路の応答（ページ 200、非公開パス・内部・開発用 404、cron 401）、今回の修正の文言、フォーカスの輪の色、フォント、nonce つき CSP、同一オリジンの確認を確かめてから 100% へ切り替えた。切り替え後も同じ確認が通り、ステージングに対する `e2e/retry-and-recovery.spec.ts` は 18 本成功・6 本対象外（ローカル D1 が要る分）。
- **回線の事情でとった手段**: (1) フォントは 1 書体 366〜484 ファイルの同時取得が失敗するので、本物の CSS とフォント 850 ファイルを 4 本ずつ取得し、`NEXT_FONT_GOOGLE_MOCKED_RESPONSES` でビルドに読ませた（成果物に本物のフォント 850 ファイル、代用の混入 0 を確認）。(2) `npm install` は Next 本体の大きなファイルで切れるので、ロックファイルだけ先に更新し、必要な 130 ファイルを 1 本ずつ・チェックサム照合つきで取得して `npm cache add` → `npm ci --offline` で入れた。
- **残り**: `npm audit` は vitest・happy-dom（テスト用。`npm audit fix` と `npm install -D` が npm の内部エラー `Cannot read properties of null (reading 'edgesOut')` で動かない）と、OpenNext の依存（上流の更新待ち）。更新後の依存でのローカル全 E2E（50 本）は、メモリ不足（空き 0.6GB）のため未実施。手順書に「切り替える前に、トラフィックを向けない版で確かめる」を追加した（`docs/operations/cloudflare-deployment.md`）。
