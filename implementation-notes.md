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
