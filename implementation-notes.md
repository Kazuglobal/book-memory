# Implementation Notes — EN 全画面 i18n / Phase A（基盤）(2026-07-25)

計画: `C:\Users\s1598\.claude\plans\snappy-tickling-nova.md`
着手前プリフライト: blind-spot-pass（Full モード）実施済み。

### Assumptions（置いた前提 / ユーザー承認済み）
- [A1] Locale の真実源は **URL 優先**: `/en*` → `en`、それ以外は `NEXT_LOCALE` cookie → `Accept-Language` → `ja`。
      `/en*` 訪問時に middleware が cookie を `en` に焼き、英語 LP → ファネルへ locale を引き継ぐ。
- [A2] root layout の動的化（`/`・`/en`・`/legal`・`/support` が静的レンダリングを失う）は**許容**する。
- [A3] Phase B に向け、`renderWithIntl(ui, {locale:'ja'})` テストヘルパを Phase A の成果物に含める。
      `messages/ja.json` の値は現行の日本語文言をそのままコピーするため、既存テストの日本語アサートは無改修で通る。
- [A4] `next.config.mjs` は phase 関数形を維持し、`next-config.test.ts` を**無改修で緑**に保つ。
- [A5] LP body（`src/components/lp/omoide/copy.ts`）は MVP では next-intl 化しない。LangSwitch に cookie 書き込みのみ追加する。

### Decisions（調査に基づき自分で下した判断）
- [D1] **`createNextIntlPlugin` は phase 関数形を受け付けない**（`(nextConfig?: NextConfig) => NextConfig` のみ／
      `node_modules/next-intl/dist/types/plugin/createNextIntlPlugin.d.ts`）。そこで **phase 関数の内側で `withNextIntl(config)` を適用**する。
      `getNextConfig` の戻りは `Object.assign({}, nextConfig, nextIntlConfig)` で、`turbopack` も `{...nextConfig.turbopack, resolveAlias}` と
      マージされるため `distDir` / `turbopack.root` / `headers` は保持される＝ [A4] を満たす。
- [D2] locale 解決ロジックは **`src/lib/localeResolution.ts` に純粋関数として切り出す**。middleware（edge）・
      `i18n/request.ts`（RSC）・`requestLocale.ts`（API）の3経路が同じ規則を共有し、単体テストできるようにするため。
- [D3] URL からの locale 判定は middleware でのみ可能（RSC は pathname を安全に取得できない）。
      middleware が解決結果を **`x-locale` リクエストヘッダ**に載せ、`i18n/request.ts` はそれを読む。
      ヘッダ欠落時は cookie / Accept-Language に自力フォールバックする（middleware matcher 外でも壊れないように）。
- [D4] LocaleSwitcher は**サーバーアクションではなくクライアント側 `document.cookie` + `router.refresh()`** で実装。
      ヘッダーに form/POST を常設せずに済み、LP の LangSwitch と cookie 書き込みヘルパを共有できるため。
      よって cookie は `httpOnly: false`（機密情報ではない）。
- [D5] `NextIntlClientProvider` は Server Component から props なしで描画する（server 版が locale/messages を自動継承）。
      messages の二重シリアライズを避けられる。
- [D6] `messages` は静的 import マップ（`ja: () => import(...)`）で読み込む。テンプレートリテラルの動的 import が
      webpack のコンテキストモジュール化に依存するのを避けるため。
- [D7] `marketingCopy`（`src/lib/i18n.ts`）を撤去し、`src/__tests__/i18n.test.ts` の該当アサートを辞書ベースへ置換。
      プランは「未使用のデッドコード」としていたが、実際は同テストが参照していた（プランの事実誤認）。

### Deviations（計画からの逸脱）
- [X1] 遭遇: プランは locale を **cookie 単独**で解決する設計だったが、`/en`・`/en/legal`・`/en/support` が
      既に独立ルートとして実在し（`src/app/en/`）、cookie 単独では URL と二重の真実源になる。
      選択: URL 優先 + cookie フォールバックへ変更（ユーザー承認済み [A1]）。
      理由: 英語 LP への直リンク・検索流入で cookie が未設定のとき、プラン原案では chrome が日本語のままとなり、
      本作業が解消しようとしている導線崖（監査 N-M2）がそのまま残るため。
- [X2] 遭遇: プランは `next.config.mjs` をプラグインで「ラップ」する想定だったが、プラグインは関数形 config を扱えない。
      選択: phase 関数の内側で適用（[D1]）。理由: `distDir` 分離（`.next-dev`）と `next-config.test.ts` を両方守るため。
- [X3] 遭遇: `npm install next-intl` を誤って親ディレクトリ `C:\Users\s1598\storybook-app` に対して実行した
      （そこにも `package.json` が存在した）。選択: `npm uninstall next-intl` で当該 package.json を元の内容
      （`@google/design.md` のみ）に戻し、`omoide-ehon/` で再インストール。理由: 意図しない依存の混入を残さないため。

### Verification — Phase A 完了ゲート（2026-07-25 実行）
- `node node_modules/typescript/bin/tsc --noEmit` → エラー 0
- `node node_modules/vitest/vitest.mjs run` → **88 files / 713 tests passed**（新規 3 ファイル・31 テストを含む）
- `node node_modules/next/dist/bin/next build --webpack` → exit 0 / `✓ Compiled successfully`
  - `next-config.test.ts` は**無改修で緑**＝ [A4] 達成
  - 既存 85 テストファイルも全緑＝ ja 辞書が現行文言と一致していることの裏付け [A3]
- 観測: ビルド後のルート一覧で `/`・`/en`・`/legal`・`/support` が `○ (Static)` から **`ƒ (Dynamic)`** に変化。
  [A2] で許容済みの想定どおりの副作用であることを実測で確認した。
- 既知の warning（本変更とは無関係・既存）: `The "middleware" file convention is deprecated. Please use "proxy" instead.`（Next 16 の規約変更）

### Adversarial Review — 指摘と対応（2026-07-25 / 4視点並列レビュー、CONFIRMED 10・PLAUSIBLE 3）
重複を除くと独立した欠陥は 6 件。全て修正済み（コミット 2 本目）。

- **[R1] 不正な NEXT_LOCALE cookie でサイト全体が 500（最重要）** — `localeFromCookieHeader` が cookie 値を
  無防備に `decodeURIComponent` に通しており、`NEXT_LOCALE=%` で `URIError` を送出。middleware は全ページ・
  全 API で走り try/catch も無いため、同一オリジンの任意のスクリプトが 1 行で恒久的な全面 500 を作れた。
  cookie を消せるはずのページ自体も 500 になり自力復旧不能。**修正**: locale コードにエスケープは不要なので
  デコードせず生値を検証する。回帰テストを middleware 側にも追加。
- **[R2] Accept-Language だけで chrome が英語化し、日本語本文と混在** — Phase B 前の現時点では本文は全画面
  日本語固定なので、英語ブラウザには「英語ヘッダ/フッタ＋日本語本文＋`<html lang="en">`＋英語 title/OG」という
  混在ページが出ていた。**修正**: 解決順から Accept-Language を撤去（URL → cookie → ja）。パーサ自体も削除。
  本文が英語化される Phase B 完了時に、テストごと復活させる。
- **[R3] `/en` 訪問のたびに cookie を en へ上書き** — 利用者が切替器で選んだ日本語がリロード 1 回で無言で
  巻き戻っていた。**修正**: cookie が未設定のときだけ焼く（既存設定の変更は切替器の責務）。
- **[R4] LP フッタが実在しない `/en/library` へリンク（404）** — `Sections.tsx` が `EN_MIRRORED_PATHS` と
  独立に `/en` を機械的に前置していた。**本コミット由来ではなく既存バグ**（最終変更は `0b3cf29`）だが、
  新設した `localizedPathname()` で 1 箇所に集約できるため同時に修正。
- **[R5] `/EN` を大小文字無視で en 判定** — Next のルーティングは大小文字を区別するため `/EN` は 404。
  そこに 1 年間の `NEXT_LOCALE=en` を焼いていた。**修正**: 完全一致に変更。
- **[R6] 動的化の影響範囲がコミットメッセージの記述より広い** — [A2] では `/`・`/en`・`/legal`・`/support` の
  4 ページと書いたが、実際には root layout を共有する**全ページ**（`/shelf/new` などファネル入口を含む）が
  静的レンダリングを失う。判断自体は変えない（許容）が、記述として不正確だったのでここで訂正する。

PLAUSIBLE 3 件のうち P1（Accept-Language の q パラメータ解析の不備）と P3（同関数の到達不能コード）は
[R2] のパーサ撤去で消滅。P2 は [R3] と同一事象で解消済み。

### Open Questions（未解決）
- ~~[Q1] `omoide-ehon/` 配下が git 未追跡~~ → **誤り。解決済み（2026-07-25）**。
      `omoide-ehon/` は独立したリポジトリとして最初から適切に追跡されていた（546 ファイル・実履歴あり）。
      誤読の原因: cwd が親の `storybook-app/` のときに `git ls-files omoide-ehon` を実行し、ホームディレクトリ
      (`C:/Users/s1598`) 側のリポジトリを見ていたため。`storybook-app/.git` は `info/exclude` のみの壊れた
      `git init` 残骸（HEAD/objects/refs なし＝履歴ゼロ）で、git はこれを無効として親へ遡るため紛らわしかった。
      **教訓**: 入れ子リポジトリのある環境では、git の問い合わせは必ず対象ディレクトリを cwd にしてから行い、
      `git rev-parse --show-toplevel` で解決先を確認してから結論を出すこと。
- [Q2] CSP `enforce` モードでの next-intl 実測が未実施（RSC payload 経由のため inline script は増えない想定）。
      Phase A の検証で `next build` は通すが、enforce での実ブラウザ確認は Phase B の手動 E2E に回す。

---

# Phase B — コアファネル UI の全画面 i18n（2026-07-29）

実施方式: 下準備（199fc32）→ 14グループ並列ワークフロー（d8edd02）→ 敵対的レビュー → 修正コミット。

### 構造上の決定
- [D8] 辞書は namespace 別ファイル（`src/messages/{ja,en}/<ns>.json`）+ barrel（`ja.ts`/`en.ts`）に分割。
      並列エージェントの書き込み競合を「1 namespace = 1 オーナー」で構造的に排除するため。
      namespace 追加時は json 2つ + barrel 2行 + key-parity は i18n.test.ts が担保。
- [D9] constants.ts のプラン/スタイル表示名は辞書でなく `LocalizedText {ja,en}` + `pickText(label, locale)`。
      価格・promptModifier など非翻訳フィールドと同居するデータであり、辞書キーの動的参照
      （テンプレートリテラルキー）による型安全性低下を避けるため。
- [D10] server component テストは `vi.mock("next-intl/server", ...)` を共通ヘルパ
      `src/test-utils/intlServer.ts`（実カタログ + createTranslator）で行う。14グループが
      各自モックを手書きして流儀が割れるのを防ぐため下準備で先に用意した。

### 検証（全て実出力で確認）
- tsc --noEmit 0 errors / vitest 100 files・762 tests 全緑（+11 files, +43 tests）/
  next build --webpack 成功 / 対象40ファイルの残存表示日本語ゼロ（JSX コメント2行のみ）
- ja 辞書 518 キーは変換前文言の逐語コピー方針 — 既存テストのアサーション無改修で全緑が裏付け

### 敵対的レビュー結果（6視点 + 反証検証: CONFIRMED 0 / PLAUSIBLE 0 / MINOR 13）
critical/major はゼロ。ICU 全 1050 メッセージのパース + フォーマット実行検査もエラー0。
MINOR のうち修正したもの（3コミット目）:
- 死コード除去: `getCheckoutSuccessProcessingMessage`（checkout.ts、辞書と重複）+ 対応テスト、
  `READER_FONT_SIZE_LABELS`（readerFontSize.ts）
- en 用語統一: "connection error" → "network error"（4キー、ja の再試行文言有無に合わせ調整）、
  "bookshelf" → "shelf"（2キー）、regenerate.proceed に "regeneration" を明示、
  cardLead の直訳調（"one picture book"）を自然化
- ja 空白統一: JSX 改行圧縮由来の文中半角スペースを除去（shelfPack.redeem.description）

### 既知の残タスク（意図的スコープ外）
- [P2-1] `shelfMessages.ts`（LINE 招待/リマインド文面）は ja 固定のまま — プラン Phase 2 スコープ。
      en ロケールでもコピーされる文面だけ日本語になる点は既知の制限。
- [P2-2] `qa/book-viewer` ページ（内部 QA 用）と legal/privacy/support の ja/en 二重実体は Phase 2。
- [P2-3] checkout.success 配下 7 キーは ja のみ <br></br> を含む（en は1文構成の意図的判断、動作正常）。
- [P2-4] マーケ文面の「絵本」は book / picture book / memory book が文脈使い分けで並存
      （機能 UI は "book" 統一、ブランドレベルは meta の "memory book"）。レビュー上 minor、現状維持。

---

# Phase C — API エラー i18n / Phase D — 生成物 locale 化（2026-07-29）

実施方式: C = インベントリ単独エージェント（errors 辞書 75 キー + apiErrorText 構築）→ ルート群別
5 並列変換 → 共通エラー locale 伝播スイープ。D = Core（prompts/geminiText）→ 並列伝播
（interviews / checkout 経路）。コミット: 1fd890a (C), 4d46b04 (D), + レビュー修正。

### 決定・逸脱
- [D11] API エラーは errors namespace + `apiErrorText(locale, key, values)`（use-intl createTranslator、
      edge 安全）。ApiErrorKey は ja カタログから型導出。
- [X4] プラン原案の「クライアントが body に locale を付与」は不採用 — middleware の x-locale /
      NEXT_LOCALE cookie で同情報が届くため getLocaleFromRequest に一本化（スキーマ・クライアント変更ゼロ）。
- [X5] Stripe metadata.locale は非 ja のときのみ付与（欠落 = ja と定義）。既存テストが metadata を
      deep-equal 検証しており「ja 時バイト同一」を守るため。読み側は isSupportedLocale 検証 + ja フォールバック。
- [D12] 絵本の生成言語は「購入時」の locale（Stripe session.metadata、署名付き）を使用。
      redeem（まとめ払い）は Stripe セッションが無く redeem 時 = 購入時なのでリクエスト locale を直接使用。

### 敵対的レビュー（C+D 合同・5視点 + 反証検証: CONFIRMED 2 / PLAUSIBLE 0 / MINOR 16）
- **[R7] redeem 経路の locale 欠落（CONFIRMED・修正済み）**: 幹事まとめ払いのシート消費
      （唯一の非 Stripe 本番決済経路）が locale を渡さず、en 参加者の絵本が常に日本語生成になっていた。
      webhook/verify と同じ `...(locale === ja ? {} : { locale })` パターンで修正 + 伝播テスト追加。
- **[R8] en 語数バジェットが上限に近すぎ（CONFIRMED・修正済み）**: 「about 50-60 words」は
      MAX_PAGE_TEXT_LENGTH=400 の 82-87% で、1 ページの超過が決済済み絵本全体の生成失敗 → 自動返金
      に直結。「about 45-55 words — never more than 60 words (roughly 350 characters)」へ、
      タイトルも「3-5 words, at most 30 characters」（6語は30字と矛盾）へ修正。
- MINOR 修正: en errors の "group payment" → "shelf pack"（Phase B 用語へ統一）、サポート窓口
      表現統一、en フォールバック質問の口語化。

### 既知の残タスク（意図的スコープ外・レビューで再確認）
- [P2-5] Stripe Checkout の商品名/説明（product_data）は ja 固定（Phase 2）。
- [P2-6] アクセス復元メール（bookRecovery/email）は ja 固定（Phase 2）。
- [P2-7] coverPreview / moderation プロンプトは ja 指示のまま（MVP スコープ外。moderation は
      en コンテンツにも判定は機能する）。コメント匿名表示名「匿名」も ja 固定（データ既定値）。
- [P2-8] regenerate は「再生成時の UI locale」で生成される（元の絵本の言語ではない）。
      仕様として許容（言語を変えて再生成できる自由度でもある）。webhook regenerate 経路の
      locale テストは未追加。
- [P2-9] dev simulate-payment は locale 非対応（開発専用・本番 404）。

### 最終レビュー（/adversarial-review・フェーズ横断: CONFIRMED 3 / PLAUSIBLE 8）
CONFIRMED（修正済み）:
- **[R9] errors namespace が全ページのクライアントペイロードに常時配信**: props なしの
  NextIntlClientProvider が全カタログを継承し、API 専用の errors 辞書（STRIPE_SECRET_KEY 等の
  env 変数名を含む運用者向け診断文言も）を全訪問者の HTML に埋め込んでいた。layout.tsx で
  getMessages() から errors を除外して明示的に渡す形へ修正。本番ビルド + curl で
  除外を実証（ペイロード −6.8KB）。
- [R10] useLocale() の冗長な実行時再ガード（ShelfPackPanel/PackRedeemCard、型・実行時とも
  到達不能なデッドコード）を除去し他 6 コンポーネントと統一。
- [R11] en 通信エラー文言の句点ドリフト 2 キーを多数派へ統一（構造的な common 集約は Phase 2 [P2-10]）。

PLAUSIBLE への対応:
- タイトル指示 "at most 30 characters" は zod ハード上限と余裕ゼロ → "about 25 characters" へ（即修正）。
- [P2-10] 汎用文言（通信エラー等、ja 側 14 namespace × 18 箇所に複製）の common 集約は Phase 2。
- [P2-11] モデレーションプロンプトの en 対応（公開ゲートが ja 指示のまま en 判定）は Phase 2。
- [P2-12] EN 決済画面の「Legal Disclosure」リンクが ja のみの /legal/tokusho に遷移 —
  Phase 2 の legal 二重実体統合で解消する。
- [P2-13] インタビュー言語は cookie/header から毎回解決（DB 非永続、スキーマ変更なしの決定 [X4] の
  帰結）。途中で言語を切り替えると質問が混在し、絵本言語は決済時 locale に従う。仕様として許容・記録。
- processPayment 系の条件付き locale spread（4箇所）は「ja 時の呼び出し形状バイト同一」を
  テストで固定するための意図的パターンとして維持。

---

# Phase 2 + en E2E（2026-07-30）

Phase 2（b62bbc8）: Stripe 商品名 / 復元メール / LINE 定型文 / moderation・coverPreview プロンプト /
legal・support 統合（/en/legal/tokusho 新設・EN_MIRRORED_PATHS 拡張）/ 共通文言 common 集約。
LP 装飾タイトルの EN 化は既存実装と判明（テストのみ追加）。詳細はコミットメッセージ参照。

レビュー修正: Phase A [R2] で一時撤去していた `Accept-Language` を、全公開導線の翻訳完了に
合わせて locale 解決へ復活（URL → cookie → Accept-Language → ja）。Cookie のない初回訪問でも
`/join`・`/share`・`/shelf` がブラウザ設定に従う。復元メールの locale は署名済みトークンにも
格納し、別端末で開いた確認画面へ `NEXT_LOCALE` cookie として安全に引き継ぐ。

### en E2E（HTTP レベル・dev サーバー実走）
Chrome 拡張未接続のためブラウザ操作は不可 → dev サーバーへの HTTP 検証で代替。確認済み:
- `/en` 訪問で NEXT_LOCALE=en cookie（1年）が焼かれ、chrome/LP が英語化
- en cookie 付きで /shelf/new・/recover・/checkout/cancel・/library・/shelf/[uuid] が全英語
  （残存日本語は言語切替ボタンの「日本語に切り替える」= 仕様、legal の事業者情報 = データ値のみ）
- /en/legal・/en/legal/privacy・/en/legal/tokusho（新設）・/en/support すべて 200・英語
- API エラーが cookie の locale に追従（en → 英語 / 既定 → 日本語）
- 外部からの x-locale ヘッダ偽装は middleware が上書きして無効化（仕様どおり。
  実サーバー経由の API で en を得る正規経路は cookie）
- 検証スクリプト: scratchpad/e2e-en.mjs（セッション一時領域）

### 未実施（環境ブロック・要ユーザー環境）
- [E2E-1] DB 書き込みを伴うファネル実走（本棚作成→参加→インタビュー英語質問→選択→決済手前）:
      ローカル Supabase（127.0.0.1:54322）が停止・Docker Desktop 未起動のため不可。
      `supabase start` 後に scratchpad/e2e-en.mjs の後半（API funnel）が通る想定。
- [E2E-2] 実ブラウザでの見た目確認・CSP enforce 実測（[Q2]）: Chrome 拡張接続後に実施可。

# UX 総点検と改善（2026-10-27）

計画・契約・キュー・逸脱ログは `docs/review/ux-audit-2026-10-27.md` に集約する（ここには要点だけを残す）。
- 実行環境はローカル D1 と dev（3100）。上の E2E-1 は、Supabase ではなくローカル D1 のシードで実施できるようになった。E2E-2 は Playwright で実ブラウザ確認を行う。
- Deviations の要点: 決済の再購入は「同じ条件なら再開、違えば失効させて新規」にする。Payment の `failed` は schema コメント上の正規値だが、書き込む既存コードは無い。タップ領域は 24px（AA）を必須、44px を目標とする。

# 絵本ページを本棚と同じ開き方に・スマホは 1 画面でスワイプ（2026-11-19）

計画: `C:\Users\s1598\.claude\plans\image-9-squishy-lynx.md`

### Assumptions（推奨デフォルト。計画の承認で確定）
- 本文があふれるページは、本文の枠の中だけスクロールする（下にぼかし）。ページ全体はスクロールしない。
- スワイプはめくりが指に付いてくる形（`useTurnMotion` の startDrag/moveDrag/endDrag）。縦の動きは本文のスクロール。
- 「開き方ごと」変えるのは `/book` だけ。`/share` は構成を残し、表紙と 1 画面リーダーだけ新しくなる。
- 表紙の No. 札は、棚に並んでいる本だけ（番号は棚と同じ古い順）。

### Deviations（計画からの逸脱）
- 表紙の CSS は新しい CSS モジュールではなく `globals.css` の `.picture-book-cover` と `.archive-cover__*` に置いた。
  共有ページのデスクトップ寸法やめくりの面（`.page-leaf__face > .picture-book-cover`）など、既存の配置ルールが
  このクラスを目印にしているため。使われていなかった `.picture-book-cover__*` の旧ルールは消した。
- `/book` の下の部品（本棚への導線・共有・作り直し）は `OwnerBookView` の children として渡し、「マイライブラリ」は
  `OwnerBookView` が描く。サーバーのページで翻訳を読まずに済み、既存のサーバーテストの作りを保てるため。
- 本文の枠（`.mobile-book-page__caption`）にも `touch-action: pan-y pinch-zoom` が要った。Chrome は touch-action を
  いちばん近いスクロール容器までしか見ないので、本文の上から始めた横スワイプをブラウザが取って（pointercancel）
  めくれなかった（e2e で発見）。
- e2e のスワイプは「指を止めてから離す」。速さを残して離すと Chrome は慣性の動きを始め、次の 1 回のタップは
  それを止めるのに使われてクリックにならない。本文を縦にスクロールした後（このアプリのコードが関わらない操作）でも
  同じことが起きるので、ブラウザの標準の動きと判断した。
- 反証レビュー（1 回目、Important 4 / Nit 3）を受けて足したもの: 本文の保存を `/book` へ戻す（`onPageSaved`）、
  編集中の Esc は編集だけを取り消す、共有の設定を `OwnerBookView` の中で描いて公開・非公開に追いつく
  （`router.refresh()`）、持ち主のシートでは「公開リンクを準備中」を出さない（`pagesViaShareLink={false}`）、
  スワイプと決まった時点でシェルに pointer capture（iOS で押した要素が差し替わっても指の動きを受け取る）、
  めくりかけて戻したときの本文の位置、h2、布の色、320px 英語の上の帯の重なり。
- 反証レビュー 2 回目（Important 1 / Nit 1）: 編集中の Esc は「フォーカスが入力欄にあるか」ではなく「編集中か」
  （`data-editing`）で判定する。Tab で「保存」へ移ったり余白を押したりしてから Esc を押すと、シートが閉じて
  打った文が消えていた。取り消し・保存のあとはフォーカスを「編集」ボタンへ戻す。iOS の保険として、押した要素にも
  move / up のリスナーを付ける（同じイベントは 1 回だけ扱う）。
- 反証レビュー 3 回目（Important 1 / Nit 1）: dialog の cancel を止めるだけでは、操作をはさまない 2 回目の Esc を
  Chrome が止めさせず、シートがブラウザに閉じられて後始末が走らなかった（素の dialog で実験して確認）。規約どおり
  パッチを重ねず方式を変え、編集中は Esc の keydown（document の capture）を止めて閉じる要求そのものを起こさない。
  ブラウザが閉じた場合も dialog の `close` で後始末する。保存の通信中の Esc は編集を取り消さない。3 往復の上限に
  達したので、この最後の直しは 4 回目のレビューではなく、実験・単体テスト・e2e で確かめた。
- pointer capture の後始末で `lostpointercapture` を聞くときは `ev.target === シェル` に限る。シェルが capture を
  取ると、押した要素（表紙の絵・本文）が暗黙の capture を失い、そのイベントが泡のように上がってくる。それに反応して
  スワイプが始まった瞬間に終わっていた（e2e が 16 回中 4 回落ちて発覚）。
