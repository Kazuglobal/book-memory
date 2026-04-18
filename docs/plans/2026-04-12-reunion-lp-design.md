# 同窓会幹事向けLP リデザイン設計

## Goal

`https://hands.net/app/` のレイアウトと空気感をかなり忠実に参照しつつ、`おもいでえほん` のトップページを
`同窓会の幹事` 向けの強い広告LPへ再設計する。

最重要コンバージョンは `まず幹事が無料で棚を作る` に置く。

## Product Positioning

- 主ターゲット: 同窓会の幹事
- 主CTA: `無料で本棚を作る`
- 副導線:
  - 招待URLを受け取った参加者向け導線
  - すでに本棚を持っている幹事向け導線

このLPは「個人向けに絵本を作るサービス」ではなく、
「同窓会を浅い近況報告で終わらせず、再会を深くするための幹事向け本棚体験」
として見せる。

## Reference Mapping

`hands.net/app` の構造と役割を以下のように置換する。

### 1. Hero / App Introduction

参照LP:
- 大きなKV
- ダウンロード導線
- アプリの全体像を一目で説明

本LP:
- 左: 幹事向けの強いコピー
- 右: 絵本モック
- 主CTA: `無料で本棚を作る`
- 副CTA: `参加URLを受け取った方はこちら`

### 2. Easy Onboarding Block

参照LP:
- `入会店舗を選ぶだけ`
- 簡単に始められることを見せる

本LP:
- `幹事がやることは3つだけ`
- `棚を作る → URLを送る → みんなの絵本が集まる`

### 3. Three Benefits

参照LP:
- `ハンズクラブに入ってうれしい3つのこと`

本LP:
- `幹事が本棚を作ると、再会が深くなる3つの理由`
- 3つの主訴求:
  - 会う前から、みんなの今が読める
  - 当日の会話が、思い出話だけで終わらない
  - その日で終わらず、同期の本棚として残る

### 4. Practical Use Flow

参照LP:
- 検索 / 在庫確認 / 店舗受け取りの実利用説明

本LP:
- 招待送信
- 参加者の回答
- 絵本生成
- 当日に本棚を見る

### 5. Existing Member Guidance Replacement

参照LP:
- 既存カード会員向けの移行導線

本LP:
- `すでに本棚を作った幹事へ`
- `招待URLを受け取った方へ`

### 6. Final CTA

参照LP:
- もう一度ダウンロード導線

本LP:
- もう一度 `無料で本棚を作る`
- サブコピーは、イベント価値の最大化で締める

## Message Strategy

### Core Promise

同窓会を、近況報告だけで終わらせない。

### Supporting Messages

- 会う前から、お互いの人生を読める
- 幹事の準備は重くない
- その場限りではなく、あとから残る

### Copy Tone

- 機能列挙ではなく、感情価値と幹事メリットを先に置く
- `簡単` `自然` `残る` `深くなる` を繰り返し使う
- 現行LPよりも広告らしく、短く強く伝える

## Visual Direction

### What to Preserve from Reference

- 白基調
- 広告LPらしい静けさ
- 余白の整い方
- セクション構成の密度
- CTA の反復
- 説明画像と文章の組み合わせ方

### What to Change for Product Fit

- 絵本モックと本棚モチーフを差し込む
- 参照LPの「アプリスクリーンショット」相当を「絵本ページ」へ置換する
- 既存のパステル全面推しは抑え、絵本部分だけ温度感を残す

## Animation Policy

`hands.net/app` の広告LPらしい静的な強さを保つため、
アニメーションは `要所だけ動かす`。

### Centerpiece Animation

- 主役: `ページめくり`

### Placement

- Hero 右側の絵本モック
- 中盤の利用イメージセクション内の小さな絵本
- 末尾CTA直前の短い演出

### Rules

- LP全体は静的
- 動くのは絵本だけ
- 常時ループし続けるより、短い周期または一度見せる挙動を優先
- スクロール連動の大掛かりな演出は入れない

## UX Constraints

- 主CTAは全セクションで `無料で本棚を作る`
- 副導線は主CTAの邪魔をしない
- 情報量は多くても、意思決定は一つに絞る
- モバイルでもヒーロー訴求が崩れない

## Implementation Scope

- [`src/app/page.tsx`](C:/Users/s1598/storybook-app/omoide-ehon/src/app/page.tsx:1) を全面刷新
- LP専用の軽量な絵本アニメーションコンポーネントを追加
- 必要なスタイルを [`src/app/globals.css`](C:/Users/s1598/storybook-app/omoide-ehon/src/app/globals.css:1) に追加
- 必要に応じて [`src/app/layout.tsx`](C:/Users/s1598/storybook-app/omoide-ehon/src/app/layout.tsx:1) のコンテナ幅をLP向けに調整

## Success Criteria

- 参照LPの骨格と空気感が一目で感じられる
- ひと目で `同窓会幹事向け` だとわかる
- 主CTA が `無料で本棚を作る` に統一されている
- ページめくり演出が入っていても、LP全体はうるさくない
- 既存導線 `/shelf/new` と参加導線へ自然につながる
