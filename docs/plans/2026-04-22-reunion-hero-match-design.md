# LP Hero Match Design

## Goal

参照画像のヒーローセクションを、`おもいでえほん` のLP上で既存アセットと HTML/CSS だけを使って
全ブレークポイント対応でできる限り忠実に再現する。

## Scope

- 対象はトップページのヒーローセクションのみ
- 左側コピー、CTA、特徴カード、ヘッダー導線、右側ビジュアルを含む
- 参照画像そのものの埋め込みは行わない

## Constraints

- 新規の合成画像を追加しない
- 既存の `public/books/**/page-*.png` と `public/lp/*` は再利用してよい
- 実装は既存の Next.js App Router 構成に収める
- モバイル、タブレット、デスクトップを同時に整える

## Visual Strategy

### Left Column

- 文言は現行の訴求を維持
- 文字サイズ、行長、余白、CTA 幅を参照画像に寄せる
- 3つの特徴カードは白背景の小型チップとして横並び化する

### Right Column

- `hero-cover.png` の静的埋め込みは外す
- 木製スタンド、本棚の4冊、机、開いた本、左下の閉じ本、丸型吹き出し、右上の葉影を分解して HTML/CSS で構築する
- 表紙のタイトルは CSS 上で重ね、挿絵部分には既存ページ画像を流用する

### Responsive Behavior

- Desktop: 2カラム固定で参照画像に近い構図を維持
- Tablet: 右ビジュアルを縮めつつ重なり順を維持
- Mobile: コピーを先頭に縦積みし、右ビジュアルは構図を簡略化しながら雰囲気を残す

## Technical Approach

- `src/components/lp/HeroVisual.tsx` を静的画像分岐から DOM ベースの構成へ差し替える
- `src/app/globals.css` のヒーロー関連スタイルを全面調整する
- `src/app/page.tsx` は必要最小限の構造調整に留める
- `src/__tests__/home-page.test.ts` にヒーロー専用の回帰テストを追加する

## Success Criteria

- 参照画像と見比べて、構図・密度・タイポ・CTA 配置が一目で近い
- `hero-cover.png` に依存せず DOM ベースで右ビジュアルを描画している
- モバイルでも導線が崩れず、主要要素が順序よく読める
- 既存のホームページ回帰テストが通る
