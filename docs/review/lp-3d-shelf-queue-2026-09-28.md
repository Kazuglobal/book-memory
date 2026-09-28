# LP の 3D 本棚 修正キュー（2026-09-28）

- 要望: LP の本棚を「もっとリアルに」。
- 決定: `/shelf` の 3D 本棚を流用し、ヒーローと「みんなの本棚」の節の両方を変える（ユーザー判断 2026-09-28）。
- 方針: `Shelf3DExperience` にデモ用の差し込み口（`loadPages` / `demo` / `autoAdvanceMs`）を足す。`/shelf` の既定の動作は変えない。
  - LP はサーバー描画の CSS 版を残し、WebGL が使えるクライアントだけ 3D に差し替える（SSR の文言テストと、非対応端末への配慮）。

進め方: 1 件ずつ「修正 → `/verify-change` → 緑ならコミット → この表を更新」。`git add` は変更したファイルを 1 つずつ明示する。

| # | ID | 内容 | 状態 | コミット |
|---|---|---|---|---|
| 1 | C | `Shelf3DExperience` の既定の動作を固定する characterization テスト | ✅ | 849169a |
| 2 | P | `loadPages` / `demo` / `autoAdvanceMs` の追加 | ✅ | (本コミット) |
| 3 | D | LP の見本データ（ja/en、表紙・ページ） | ⬜ | |
| 4 | W | LP 用のラッパー `LandingShelf3D`（SSR は CSS 版、idle 後に 3D） | ⬜ | |
| 5 | H | ヒーローを 3D 本棚に | ⬜ | |
| 6 | S | 「みんなの本棚」の節をクラスのタブと 3D 本棚に | ⬜ | |
| 7 | M | LP の CSS アニメーションを reduced-motion に対応させる | ⬜ | |
| 8 | E | e2e（SwiftShader）と見た目の確認（PC とスマホ） | ⬜ | |
| 9 | G | 全ゲート・敵対的レビュー・PR | ⬜ | |

## Deviations

## 1. C 検証結果
- `shelf3d-experience.test.tsx` に 3 件追加（今のコードのまま緑）。
  - 「よむ」で `/api/share/<uuid>` を取得し、読書中も共有リンクを残し、既読を記録する。
  - 共有前の本は通信せず「公開リンクを準備中」を出す。
  - HUD にいいね・コメント数、並べ替え、未読の案内が出る。
- tsc エラー 0、全 vitest 緑。

## 2. P 検証結果
- `Shelf3DExperience` に `loadPages` / `demo` / `autoAdvanceMs` / `fallback` / `stageClassName` を追加した。`ShelfHud` と `ShelfAccessibleList` には `demo` を追加した。
- demo モードでは次を出さない: 共有リンク、いいね・コメント数、並べ替え、未読、既読の記録、「公開リンクを準備中」、下部の「本棚: …」。本は渡された順に並べる。WebGL が無いときは、カード一覧の代わりに `fallback` を出す。
- 自動送りは `goToIndex` → `browseTo` を通す（動きの決まりを守る）。止める条件: 棚に触れた（ボタンを含むポインタとキー、横ホイール）、読書中、画面外、reduced-motion、本が 1 冊だけ。
- 新規 `shelf3d-demo.test.tsx`（6 件）。既定動作の characterization（10 件）も緑。tsc エラー 0、全 vitest 緑。
