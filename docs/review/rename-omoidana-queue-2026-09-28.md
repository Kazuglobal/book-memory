# サービス名変更「おもいだな」と SEO 修正キュー（2026-09-28）

ユーザー判断（2026-09-28）:
- サービス名を「おもいでえほん」から **「おもいだな」**（英語表記 **Omoidana**）に変える。
- ドメインは **`omoidana.com`**。Cloudflare Registrar でユーザーが取得する。
- 理由:
  - `omoide-ehon.com` / `.jp` は他者が取得済みで、`.com` では同名の絵本紹介ブログが動いている。
  - Cloudflare Registrar では `.jp` を扱わない。
  - 「おもいだな」は既存サービスと重ならない造語で、名前での検索（指名検索）を独占しやすい。

方針:
- **変えるもの**: 利用者の目に触れる表記。画面の文言、メタデータ、法務ページ、メール件名・本文、Stripe の商品名。
- **変えないもの**: インフラの識別子。Worker 名 `omoide-ehon-*`、D1 / R2 / Queue 名、リポジトリとディレクトリ名、コード上の識別子（`OMOIDE_COPY` など）。変えると本番リソースと食い違うため。

進め方は [release-fix-queue-2026-09-27.md](./release-fix-queue-2026-09-27.md) と同じ。1 件ずつ「修正 → `/verify-change` → 緑ならコミット → この表を更新」。

状態: ⬜ 未着手 / 🔄 作業中 / ✅ 完了 / ⏸ 保留（ユーザー作業待ち）

| # | ID | 内容 | 状態 | コミット |
|---|---|---|---|---|
| 1 | N-1 | 表記の変更（messages ja/en、ページのメタデータ、法務、メール、Stripe 商品名） | ✅ | 8bc0c1f |
| 2 | S-1 | SEO: 全ページが canonical をトップに向けている問題 | ✅ | c75414b |
| 3 | S-2 | SEO: 非公開ページ（ライブラリ・本・インタビュー・決済・復旧など）に noindex | ✅ | c75414b |
| 4 | S-3 | SEO: `robots.txt` と `sitemap.xml`、ja/en の hreflang | ✅ | c75414b |
| 5 | S-4 | SEO: タイトル・説明文にキーワード（同窓会・絵本・思い出）を入れる | ✅ | b442a57 |
| 6 | D | 文書（`.env.example`、運用文書、CLAUDE.md）と全ゲート | ✅ | 75039ac |
| 7 | U | ユーザー作業: `omoidana.com` の取得ほか（下記） | 🔄（ドメイン取得済み 2026-09-28） | |

---

## 1. N-1 表記の変更
- 対象:
  - `src/messages/{ja,en}/*.json` の brand / applicationName / title / copyright など。
  - `src/app/**/page.tsx` の metadata。
  - `legal/*Content.tsx`。
  - `src/lib/bookRecovery.ts`（メール）。
  - `api/checkout/route.ts`（カスタムの商品名）。
  - 関連テストとスナップショット。
- 完了条件: 利用者に見える「おもいでえほん / おもいで絵本 / Omoide Ehon」が 0 件（`public/lp/captures` の過去の設計資料と docs の履歴記述は除く）。全 vitest が緑。
- 実施: 41 ファイル。
  - 「おもいでえほん」→「おもいだな」、「Omoide Ehon」→「Omoidana」。
  - Stripe の商品名（カスタム・`create-stripe-prices.mjs`）→「おもいだな …」。
  - `.env.example` の `EMAIL_FROM` を変更。
  - トップの title と description、OG の alt を、キーワード入りで書き直した（S-4 の一部）。
  - 汎用の「思い出絵本」（モデレーションのプロンプト）は、ブランド名ではないのでそのまま（プロンプトのバイト同一性を保つ）。
- 検証結果（2026-09-28）:
  - `git grep` で `src` / `scripts` / `.env.example` の旧表記が 0 件。
  - tsc エラー 0。全 vitest は 141 ファイル / 1178 passed。
  - 英語 title の変更に合わせて `layout-chrome.test.tsx` を更新した。

## 2. S-1 canonical
- 問題: `src/app/layout.tsx` の `alternates.canonical: SITE_URL` を全ページが継承する。`/legal` `/support` などが「トップの重複」として扱われ、インデックスから外れうる。
- 完了条件: canonical は各ページ自身の URL を指す（または付けない）。
- 実施（S-1〜S-3 は同じ `src/lib/seo.ts` を使うため、1 コミットにした）:
  - 公開ページの一覧 `PUBLIC_PAGES`（`/`・`/en`・`/shelf/new`・法務 ja/en・サポート ja/en）を 1 か所に置いた。
  - 各ページの metadata は `publicPageMetadata(path)` で、自分自身の canonical、ja/en/x-default の hreflang、`index: true` を持つ。
  - 一覧にないパスを index にしようとすると例外を投げる。
  - `/legal/tokusho` と `/en/legal/tokusho` は同じ内容の別 URL なので、canonical を元のページに向け、sitemap には載せない。
  - `SITE_URL` の既定値を `https://omoidana.com` にした（本番は `NEXT_PUBLIC_SITE_URL` で上書き）。
- 検証結果（2026-09-28）:
  - `seo.test.ts`（18 件）: ルートは noindex で canonical を持たない。11 の公開ページがそれぞれ自分の canonical と index を持つ。重複 URL の canonical、一覧外は例外。
  - tsc エラー 0。全 vitest は 142 ファイル / 1196 passed。

## 3. S-2 noindex
- 問題: ルートが `robots: index` で、利用者ごとの非公開ページにも noindex が付いていない（join / share / shelf / qa には付いている）。
- 完了条件: ライブラリ・本・生成・インタビュー・絵柄/プラン選択・決済の結果・復旧・棚の作成後の管理ページが noindex。
- 実施: ルートの layout を既定で `noindex, nofollow` にし、公開ページだけが明示的に index を選ぶ形にした（新しい非公開ページを足しても、自動で noindex になる）。
- 検証結果: 上の `seo.test.ts` で確認した。

## 4. S-3 robots / sitemap
- 完了条件: `/robots.txt` が非公開パスと `/api/` を disallow し、sitemap を示す。`/sitemap.xml` に公開ページ（ja/en）が hreflang 付きで載る。
- 実施:
  - `app/robots.ts` は `/api/` と `/qa/` だけを disallow し、sitemap を示す。
  - 共有・本棚・参加のページは、あえて disallow しない。robots で塞ぐと noindex が読まれず、SNS 経由の外部リンクから URL だけ索引されうるため（noindex で制御する）。
  - `app/sitemap.ts` は `PUBLIC_PAGES` から、絶対 URL と ja/en/x-default の hreflang 付きで生成する。
- 検証結果: `seo.test.ts` で確認した。実際の配信（OpenNext / middleware 経由）は 6 番のゲートで確認する。

## 5. S-4 タイトル・説明文
- 完了条件: トップの title と description に「同窓会」「絵本」「思い出」が自然に入る。ブランド名と説明を併記する（例:「おもいだな — 同窓会の思い出を、一冊の絵本に」）。
- 実施:
  - トップ ja「おもいだな — 同窓会の思い出を、一冊の絵本に」。en「Omoidana — Turn reunion memories into picture books」。説明文と OG alt もキーワード入りにした（N-1 と同じコミット）。
  - `/shelf/new` に独自の title と description（ja「同窓会の本棚を無料でつくる」／en「Create a free reunion shelf」）。これまではトップの title を借りていた。
- 検証結果: `seo.test.ts` に `/shelf/new` の title と説明文を追加。tsc エラー 0。全 vitest は 142 ファイル / 1197 passed。

## 6. D 文書と全ゲート
- 実施:
  - CLAUDE.md（リポジトリ外）の概要を「おもいだな（旧 おもいでえほん）」に変え、SEO の決まりを追記した（noindex が既定、`PUBLIC_PAGES` に載せたページだけ index、ルートに canonical を置かない）。
  - 修正キュー（09-27）の 14 番に `omoidana.com` を追記した。
  - 過去の設計・レビュー文書（`docs/plans` など）の旧名は、履歴として残した。
- ゲートで見つけて直したもの:
  - 法務・サポートの 9 ページで、タイトルにサービス名が二重に付いていた（「サポート — おもいだな — おもいだな」）。以前の名前でも同じだった既存の不具合。ページ側のタイトルから名前を外し、テンプレートが 1 回だけ付ける形にした。
- 検証結果（2026-09-28）:
  - tsc エラー 0。全 vitest は 142 ファイル / 1197 passed（dev サーバー停止後）。
  - `build:worker:staging` / `build:worker:production` ともに成功。`/robots.txt` と `/sitemap.xml` は静的ルートとして出力される。
  - `npm audit --omit=dev`: critical 0 / high 3（受容済みの prisma CLI）。
  - 実機（dev 3100）:
    - `robots.txt` は `/api/` と `/qa/` を Disallow し、`Sitemap: https://omoidana.com/sitemap.xml` を示す。
    - sitemap は絶対 URL で、ja/en/x-default の hreflang 付き。
    - canonical: `/` → `https://omoidana.com`、`/legal/tokusho` → `/legal`、`/shelf/new`・`/support` はそれぞれ自分自身。
    - robots: 公開ページは `index, follow`、`/library` は `noindex, nofollow`。
    - `<link rel="alternate" hrefLang>` が出る。
    - タイトルの例: 「おもいだな — 同窓会の思い出を、一冊の絵本に」「同窓会の本棚を無料でつくる — おもいだな」。
  - Playwright `--workers=1`: 16 passed / 0 skipped。

## 7. U ユーザー作業（⏸）
- Cloudflare Registrar で `omoidana.com`（任意で `omoidana.app`）を取得する。
- 本番の secret: `NEXT_PUBLIC_BASE_URL` / `NEXT_PUBLIC_SITE_URL` = `https://omoidana.com`。
- メール: Resend で `omoidana.com` を送信ドメインとして認証する（SPF / DKIM）。本番の `EMAIL_FROM` を `おもいだな <noreply@omoidana.com>` にする。
- Stripe: 商品名、明細書表記（statement descriptor）、領収書のブランド名を「おもいだな / OMOIDANA」に変える（ダッシュボード）。
- 商標: J-PlatPat で「おもいだな」を確認する。
- 取得後、こちらで `env.production.routes` に `omoidana.com` を設定し、本番手順（release-fix-queue の 14）に進む。

## Deviations
- 2026-09-28: 本番 D1 はすでに 0001〜0004 まで適用済みだった（2026-09-23 14:08、`d1_migrations` で確認。データ 0 件）。CLAUDE.md と release-fix-queue の「本番は未適用」は誤りだったので訂正した。
