# CSP nonce 移行計画(監査 M-4)

最終更新: 2026-07-05 / ステータス: **本番デフォルト enforce に切替済み**

## 実装状況(2026-07-05)

nonce CSP の**仕組みは実装・検証済み**。`CSP_MODE` 環境変数で3段階ロールアウト:

| `CSP_MODE` | 挙動 |
|-----------|------|
| `off` | `next.config.mjs` の静的CSP(`unsafe-inline`)のまま。 |
| `report-only` | 静的enforcing CSPは維持しつつ、`Content-Security-Policy-Report-Only`(nonce + strict-dynamic, `unsafe-inline`無し)を追加。違反収集のみ・ブロックなし。 |
| `enforce` | nonce CSP を enforcing で発行。`next.config.mjs` 側は静的CSPを外し二重定義回避。 |
| (未設定) | **本番相当環境(`NODE_ENV`/`VERCEL_ENV`=`production`)は `enforce` を既定値として扱う。** それ以外(ローカル開発等)は `off` のまま。ダッシュボードでの設定忘れに依存しない。 |

実装: `src/lib/csp.ts`(`buildCsp`/`resolveCspMode`、ユニットテスト)、`src/middleware.ts`(リクエスト毎 nonce、edge安全、本番相当判定は `NODE_ENV`/`VERCEL_ENV` で実施)、`next.config.mjs`(同じ既定ロジックを複製し、enforce時に静的CSP除外)。Next.js 16の`proxy.ts`化は一度実施したが、ProxyはNode.js runtime固定で、安定版OpenNext Cloudflare 1.20.2はNode Middleware未対応のためWorkerビルドが失敗した。Next.js公式のEdge継続策に従い、Cloudflare adapterがNode Proxyをサポートするまでは`middleware.ts`を維持する。

実機検証(dev, `next dev`):
- report-only: enforcing CSP と report-only CSP の**両方**が出力。Next が自前の bootstrap `<script>` 11個すべてに**一致する nonce** を付与することを確認 → enforce 切替後もスクリプトは通る。
- enforce: `Content-Security-Policy` が**1本のみ**・nonce付き・`unsafe-inline`無しを確認(二重定義なし)。

**2026-07-05: 本番デフォルトを `enforce` に切替。** ロールバックが必要な場合は `CSP_MODE=off`(または `report-only`)を明示的に環境変数へ設定すれば、既定値より優先される。デプロイ後は Stripe Checkout / Three.js / Web Speech 周りで CSP violation が出ていないか監視すること。

---

## (以下、当初計画 — 2026-06-11)

ステータス: 計画(Phase 4)

## 現状

`next.config.mjs` の本番 CSP は `script-src 'self' 'unsafe-inline'`。
ユーザー/AI 生成テキストを描画するアプリとして、XSS の最終防壁が弱い。

緩和済みの前提:

- アプリコードに `dangerouslySetInnerHTML` / 生 `<script>` は **0件**(2026-06-11 grep 確認)。
  `'unsafe-inline'` を必要としているのは Next.js 自身のブートストラップ inline script のみ。
- React の JSX エスケープが第一防壁として機能しており、ユーザー入力はすべて
  zod / `parseStringField` / `MAX_*_LENGTH` で検証済み。

## なぜ今すぐ nonce 化しないか

1. **全ルートが動的レンダリングに強制される**: nonce はリクエストごとに変わるため、
   Next.js は nonce CSP を検出すると静的最適化を無効化する。LP(`/`)・legal ページの
   静的配信が失われ、コスト・レイテンシに直結する。
2. **ブラウザ実機検証が必須**: Stripe Checkout リダイレクト、Three.js(`@react-three/fiber`)、
   Web Speech API ナレーションとの相互作用は CSP violation レポートを見ながらの
   段階導入が安全。CI のユニットテストでは検証できない。

## 移行手順(Phase 4 で実施)

1. `middleware.ts` を追加し、リクエストごとに nonce を生成して
   `Content-Security-Policy` ヘッダ(`script-src 'self' 'nonce-<...>' 'strict-dynamic'`)と
   `x-nonce` リクエストヘッダを設定する(Next.js 公式パターン)。
2. まず `Content-Security-Policy-Report-Only` で 1〜2 週間運用し、
   `report-to` で violation を収集する。
3. violation ゼロを確認後、enforce に切り替え、`next.config.mjs` 側の静的 CSP から
   `script-src` を削除(二重定義回避)。
4. 静的最適化が必要なページ(LP・legal)はハッシュベース
   (`'sha256-...'`)の許可リストで対応するか、動的化のコストを受け入れるかを計測して判断。

## 受け入れ条件

- 本番 CSP から `script-src` の `'unsafe-inline'` が消えていること
- LP / インタビュー / 決済 / 絵本ビューア / 共有ページの E2E がグリーンであること
