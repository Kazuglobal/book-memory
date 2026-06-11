# CSP nonce 移行計画(監査 M-4)

最終更新: 2026-06-11 / ステータス: 計画(Phase 4)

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
