# LP の 3D 本棚 修正キュー（2026-09-28）

- 要望: LP の本棚を「もっとリアルに」。
- 決定: `/shelf` の 3D 本棚を流用し、ヒーローと「みんなの本棚」の節の両方を変える（ユーザー判断 2026-09-28）。
- 方針: `Shelf3DExperience` にデモ用の差し込み口（`loadPages` / `demo` / `autoAdvanceMs`）を足す。`/shelf` の既定の動作は変えない。
  - LP はサーバー描画の CSS 版を残し、WebGL が使えるクライアントだけ 3D に差し替える（SSR の文言テストと、非対応端末への配慮）。

進め方: 1 件ずつ「修正 → `/verify-change` → 緑ならコミット → この表を更新」。`git add` は変更したファイルを 1 つずつ明示する。

| # | ID | 内容 | 状態 | コミット |
|---|---|---|---|---|
| 1 | C | `Shelf3DExperience` の既定の動作を固定する characterization テスト | ✅ | 849169a |
| 2 | P | `loadPages` / `demo` / `autoAdvanceMs` の追加 | ✅ | 4c1116e |
| 3 | D | LP の見本データ（ja/en、表紙・ページ） | ✅ | 192285c |
| 4 | W | LP 用のラッパー `LandingShelf3D`（SSR は CSS 版、idle 後に 3D） | ✅ | 35f4f43 |
| 5 | H | ヒーローを 3D 本棚に | ✅ | 191f97f |
| 5a | H+ | **（実機確認で発見）** 背表紙が全部同じオレンジ／自動送りが動きより速い | ✅ | 566d3e2 |
| 6 | S | 「みんなの本棚」の節をクラスのタブと 3D 本棚に | ✅ | 84bdceb |
| 7 | M | LP の CSS アニメーションを reduced-motion に対応させる | ✅ | 2268e7d |
| 8 | E | e2e（SwiftShader）と見た目の確認（PC とスマホ） | ✅ | 063edc6 |
| 9 | G | 全ゲート・敵対的レビュー・PR | ✅ | (本コミット) |
| 9a | R | ready 前の 3D の舞台が Tab で届く／3D が起動しないとそのまま | ✅ | a215056 |
| 9b | R | 切り替えで高さが変わる（CLS） | ✅ | a215056 |
| 9c | R | 自動送りのたびに読み上げが走る／一時停止の手段がない | ✅ | 5966f38 |
| 9d | R | クラスを切り替えても前のクラスの本が開いたまま | ✅ | 5966f38 |
| 9e | R | 工房のタイマーで 3D の舞台が 950ms ごとに再描画される | ✅ | 8708c9e |
| 9f | R | `accentColor` の注入で /shelf の自動表紙・罫の色まで変わる | ✅ | be887af |
| 9g | R | WebGL の判定を表示直後に同期で 2 回／見本データの取り出しの重複 | ✅ | a215056・8708c9e |

## Deviations
- 9b: 切り替えでレイアウトが動かないよう、CSS 版を（見えないまま）残して高さを保つ。そのため、CSS 版のほうが高い「みんなの本棚」の節では、スマホ幅で 3D の棚の下に約 260px の余白が出る。3D の層は上寄せにして、余白は下だけに出るようにした。CLS 0 を優先した。
- #3: 見本の表紙はすべて実画像にした（計画では一部を自動の表紙にする予定だった）。LP では絵のある表紙のほうが完成品のイメージが伝わるため。自動の表紙は `/shelf` と QA ページで引き続き確認できる。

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

## 3. D 検証結果
- `ShelfScene.tsx` の書名データ（`FEATURED_BOOKS` / `CLASS_ROWS`、ja/en）を、文字列をそのまま `sampleShelf.ts` へ移した。CSS 版と 3D 版が同じデータを使う。
- 追加した関数:
  - `toShelf3DCards`: id は表紙のファイル名から作り、ja と en で同じ（布の色と寸法がそろう）。
  - `samplePages`: 4 ページ。1 枚目は表紙の絵、以降は別の挿絵を回す。文は ja/en の見本。
- 表紙はすべて既存の `lp/covers/life/*.webp` を使う。計画にあった「一部を画像なし（自動の表紙）にする」はやめた（Deviations）。
- 新規 `lp-sample-shelf.test.ts`（5 件）: id の一意性と ja/en 一致、文言の保持、画像が `public` に実在し API を指さない。`lp-shelf-scene-i18n` も緑。tsc エラー 0、全 vitest 緑。

## 4. W 検証結果
- `LandingShelf3D.tsx`:
  - サーバーと、WebGL の無い端末では CSS 版（`fallback`）だけを出す。
  - WebGL がある端末では、棚が画面から 300px 以内に近づき、かつ手が空いたとき（`requestIdleCallback`、無ければ 600ms）に `Shelf3DExperience` を動的に読み込む。
  - レンダラーができた合図（`ShelfCanvas` の `onCreated` → 新設の `onReady`）で、CSS 版からフェードで切り替える。切り替えまで 3D の層は `aria-hidden` で、ポインタも受けない。
- WebGL の判定はラッパー内に持つ（`Shelf3DExperience` を初期バンドルに入れないため）。
- `omoide.css` に、同じグリッドのセルに重ねるスタイルを追加した（reduced-motion ではフェードしない）。
- 新規 `lp-landing-shelf3d.test.tsx`（3 件）: SSR は CSS のみ、WebGL 無しでは読み込まない、画面に近づいて idle のあとにマウントし、準備ができるまで CSS 版を保ち、準備後に切り替える。tsc エラー 0、全 vitest 緑。

## 5. H 検証結果
- `LandingC.tsx` のヒーローの `<Bookshelf>` を、`LandingShelf3D` の `fallback` として包んだ。
  - 3D の棚には `heroBooks`（注目の 5 冊と、3年B組から 3 冊の計 8 冊）を並べ、3.5 秒ごとに自動で送る。
  - 舞台の高さは CSS 版に合わせて 400px（sm 以上は 440px）。
- 新規 `lp-hero-shelf.test.tsx`（2 件）: サーバーの HTML は CSS の本棚（`data-shelf3d-state="css"`）で、`<canvas>` を含まない。見本は ja/en とも 8 冊で同じ表紙。
- 既存の LP のテスト（i18n、見本の注記、`/en`、トップ）は緑。tsc エラー 0、全 vitest 緑。
- 実際のブラウザでの見た目は 8 番で確認する。

## 5a. H+ 実機確認で見つけて直したもの（SwiftShader、1280×900）
- **背表紙が全部同じオレンジ色だった。**
  - 原因: `ShelfScene` が背表紙の描画に `accentColor` を渡しておらず、`drawSpine` が既定のアクセント色一色で塗っていた。本体の側面（`BookMesh`）は `clothPaletteFor(id)` の布の色なので、絵と本体の色も食い違っていた。
  - 対処: 背表紙にも本の布の色を渡した。**`/shelf` の本物の棚も同じく色とりどりになる**（id から決まるので、同じ本はいつも同じ色）。
- **自動送り 3.5 秒は、引き出して表紙を見せる動き（約 3 秒）より速かった。** 表示中のカードの書名と、手前に出ている本がずれていた。→ 5.5 秒にした。
- 確認: 撮り直した画像で、背表紙の色が本ごとに違い（赤・焦げ茶・青など）、カードの書名と手前の本が一致する（4/8「プログラマーの夜」）。

## 6. S 検証結果
- `ShelfScene.tsx` に `ClassShelves` を追加した。3D のときは、クラスのタブ（3年A組／B組／C組と冊数、既定は B 組）で本棚を切り替える。
  - サーバー描画と WebGL 非対応の端末では、今までどおり 3 クラス分の表紙を CSS で並べる（i18n テストの文言も保つ）。
  - 左の工房と「みんなの絵本」の並び（1 冊ずつ届く演出）は変えていない。
  - この節は自動送りなし（ヒーローと二重に動かさない）。
- `LandingShelf3D` に `stageHeader`（3D のときだけ出す見出し）を追加し、テストを足した。
- 実機（SwiftShader、1280×900）: タブと 3D の棚が出て、3年B組の 7 冊が色の違う背表紙で並び、先頭の表紙が手前に出る。
- tsc エラー 0、全 vitest 緑。

## 7. M 検証結果
- 新規 `useReducedMotion` フックを追加した（変更にも追従する）。
- `Book.tsx`: 「動きを減らす」のときは自動でめくらない。
- `ShelfScene.tsx`: 同じく工房を回さず、全冊が並んだ完成の状態（5/5 冊、100%）で止める。
- `omoide.css`: `@media (prefers-reduced-motion: reduce)` で、LP 内のアニメーションとトランジションをほぼ一瞬で終える（インラインの `animation:` にも効く）。
- 3D の棚は、もともと reduced-motion のときに自動送りを止め、動きを短くする（#2）。
- 新規 `lp-reduced-motion.test.tsx`（3 件）。既存の i18n テスト（950ms の周期）も緑。tsc エラー 0、全 vitest 緑。

## 8. E 検証結果
- 新規 `e2e/lp-3d-shelf.spec.ts`（SwiftShader、3 件）:
  - ヒーローが 3D に切り替わり、自動で次の本へ進む。「よむ」で見開きが出てページが送れ、棚に戻れる。共有リンクは 0 件で、`/api/share/` への通信も 0 件。
  - 「みんなの本棚」の節で、3年A組のタブを押すと棚が切り替わる（`aria-pressed`）。
  - WebGL が無いと、ヒーローも節も CSS 版のまま（`<canvas>` 0 件）。
- 見た目（撮影して確認）:
  - PC で本を開くと、見開きに挿絵と見本の本文、ページ送りが出る。
  - **スマホ幅（390×844）で見つけて直した:** 書名のカードが大きすぎて、手前に出た本の表紙を隠していた。
    - 原因 1: HUD のカードが `/shelf` 用の大きさだった。→ デモ表示のときだけ、狭い画面で小さいカードにした（`/shelf` の見た目は変えない）。
    - 原因 2: LP の `.omoide section h2 { font-size … !important }`（540px 以下）が、3D の書名にも効いていた。→ 3D の舞台の中の見出しを除外した。
    - 撮り直して、表紙が見え、ボタンが 1 行に収まることを確認した。
- 全 Playwright（`--workers=1`、dev 3100）: **19 passed / 0 skipped**（既存 16 + 新規 3）。
- 全 vitest（dev 停止後）: 147 ファイル / 1219 passed。tsc エラー 0。

## 9. 敵対的レビュー（`main..feat/lp-3d-shelf`、27 エージェント）
- CONFIRMED 9 件、PLAUSIBLE 9 件（重複を含む）→ 9a〜9g にまとめて順に直す。
- 対応しないもの（理由）:
  - PLAUSIBLE「`onReady` がテクスチャの焼き上がり前に来る」: 切り替えの時点で棚と背表紙は描けており、表紙は数百 ms で追いつく。見た目の問題に留まる。
  - PLAUSIBLE「LP に WebGL の舞台が 2 つある」: どちらも画面外では描画を止める（`frameloop="never"`）。同時に作るコンテキストは最大 2 つで、ブラウザの上限（通常 16）には遠い。
  - PLAUSIBLE（簡潔さ）「`useReducedMotion` が他の判定と重複」「HUD に demo の分岐が散らばる」: LP の部品を `/shelf` や lib に依存させないための重複で、分岐も demo だけに限っている。

## 9f. 検証結果
- `CoverArtInput` に `spineColor`（背表紙だけの色）を追加した。`drawSpine` は `spineColor ?? accentColor ?? 既定` の順に使う。`ShelfScene` は `accentColor` ではなく `spineColor` を渡す。
- これで `/shelf` の自動生成の表紙と、表紙タイトルの罫の色は 5a より前と同じに戻り、背表紙だけが本体の布と同じ色になる。
- `shelf3d-cover-canvas.test.ts` に 3 件追加した: 背表紙は `spineColor` で塗る、無ければ既定のアクセント、表紙の絵とタイポグラフィは `spineColor` の有無で変わらない。30 passed。tsc エラー 0。

## 9a・9b・9g（前半）検証結果
- 9a:
  - 準備ができるまで、3D の層は `inert` と `aria-hidden`（Tab でも読み上げでも届かない）。
  - 15 秒たっても準備できないとき、または 3D 側で例外が出たとき（エラー境界 `Shelf3DBoundary`）は、3D を外して CSS 版に戻す。
- 9b:
  - 最初から `reserveClassName` で 3D の舞台の分の高さを確保する（ヒーロー 400/440px、クラス別 500/480px）。
  - 切り替え後も CSS 版は外さず、`visibility:hidden`・`aria-hidden`・`inert` で残す。これでセルの高さが変わらない（CLS 0）。
  - 2 つの層はセルの中で上下中央に置く。
- 9g（前半）: WebGL の判定（実際にコンテキストを作る）を、画面に近づいて手が空いたあとに移した。
- `lp-landing-shelf3d.test.tsx` を書き直した（6 件）: SSR で高さを確保する、近づくまで WebGL を判定しない、WebGL 無しでは読み込まない、準備前は inert で準備後も CSS 版を残して隠す、時間切れで CSS に戻る、例外で CSS に戻る。LP の関連テストを含めて 12 passed。tsc エラー 0。

## 9c・9d 検証結果
- 9c:
  - 自動送りが動いている間（まだ触られていない間）は、送るたびの読み上げをしない（読み上げ欄を空にする）。
  - HUD の左上に「自動めくりを止める」ボタンを出す（WCAG 2.2.2）。押すか棚に触れると止まり、以後は選択の変化を読み上げる。
- 9d: 本の一覧が替わったら（クラスのタブの切り替え）、開いている本を閉じて先頭から見せる。`/shelf` は一覧が固定なので影響しない。
- `shelf3d-demo.test.tsx` を更新・追加した: 表示中の本は HUD の書名で見る、自動送り中は読み上げない、止めるボタン、一覧の差し替えで本を閉じて先頭へ。characterization と合わせて 18 passed。
- e2e（ヒーロー）も、HUD の書名で自動送りを確かめ、止めるボタンを押すように更新した。tsc エラー 0。

## 9e・9g（後半）検証結果
- 9e: `ClassShelves` を `React.memo` で包んだ。`rows` は定数で参照が変わらないため、工房の 950ms の再描画が 3D の舞台に届かない。新規 `lp-class-shelves-memo.test.tsx` で、工房が 14 段進んでもラッパーの描画回数が変わらないことを確認した。
- 9g（後半）: `ShelfScene` の見本データの取り出しを、`sampleShelf.ts` の `featuredBooks()` / `classRows()` にそろえた。
- LP の関連テスト 8 passed。tsc エラー 0。

## 9. 全ゲート（レビュー修正後、2026-09-29）
- tsc エラー 0。全 vitest（dev 停止後）は 148 ファイル / 1228 passed。
- `build:worker:staging` / `build:worker:production` ともに成功。`npm audit --omit=dev`: critical 0 / high 3（受容済みの prisma CLI）。
- LP の初期チャンク（`3386-*.js` 99KB と `app/page-*.js`）に three.js（`WebGLRenderer`）は含まれない。three.js は動的に読む別チャンク（344KB・141KB・364KB）だけにある。
- 全 Playwright（`--workers=1`、dev 3100）: **19 passed / 0 skipped**。3D の層を上寄せにした後、LP の e2e を再実行して 3 passed。
- 撮り直した画面: PC のヒーロー（「自動めくりを止める」、表示中の本とカードが一致）、スマホのヒーローと節（表紙が見え、ボタンは 1 行、余白は下だけ）。
