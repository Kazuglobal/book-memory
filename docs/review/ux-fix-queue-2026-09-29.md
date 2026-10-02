# UX 改善キュー (2026-09-29)

ユーザー目線で「使いづらい・分かりづらい・見づらい」箇所を洗い出した結果。
コードと文言の読み取りによる点検で、実機の画面は未確認（見づらさ系は実機確認が必要）。

進め方: 1タスク = 1検証可能単位。「修正 → 検証コマンド → 緑 → チェック」を1サイクルにする。
検証の基本: `node node_modules/vitest/vitest.mjs run <対象>` / `npx tsc --noEmit` / `npm run lint`

凡例: `[ ]` 未着手 / `[x]` 完了（検証済みのみ）

---

## A. 重大（ユーザーが実際に困る）

### A-1. 日本語 IME の Enter で回答が誤送信される
- 対象: `src/components/InterviewChat.tsx:295`
- 完了条件: IME 変換中の Enter では送信されず、確定後の Enter で送信される
- [x] A-1a. 再現テストを書く（`isComposing: true` の Enter で `fetch` が呼ばれないこと）
- [x] A-1b. `onKeyDown` に `e.nativeEvent.isComposing`（と `keyCode === 229`）のガードを追加
- [x] A-1c. 通常の Enter 送信・Shift+Enter 改行が壊れていないことをテストで確認
- [x] A-1d. vitest / tsc が緑

### A-2. 幹事の「除名」が確認なしで実行される
- 対象: `src/components/ShelfBookGrid.tsx`（remove ボタン周辺）, `src/messages/{ja,en}/shelfView.json`
- 完了条件: 除名の前に確認 UI が出て、キャンセルすると何も起きない
- [x] A-2a. 確認文言を ja / en に追加（例: 「{author}さんの絵本を本棚から外しますか？」）
- [x] A-2b. 既存の削除 UI（ShelfDeleteButton の二段確認）に合わせて確認 UI を実装
- [x] A-2c. テスト: キャンセルで API が呼ばれない / 確定で呼ばれる
- [x] A-2d. 既存テスト（`remove-book-*` の testid を使うもの）を更新して緑

### A-3. 「このブラウザだけ」問題（LINE 内ブラウザ → 別ブラウザで消える）
- 対象: `ShelfJoinForm` / `PlanSelector` / `RegenerateCheckoutCard` の browserNote 系文言, `/recover`
- 完了条件: 別ブラウザへ移る前に、復元手段があることが分かる
- [ ] A-3a. 現状の cookie 引き継ぎ挙動を確認（LINE 内ブラウザ→Safari で何が消えるか）
- [x] A-3b. 方針決定（文言強化のみ / 復元メールを購入前から案内 / 参加ページに「ブラウザを変えないで」表示）
- [x] A-3c. 方針に沿って文言・導線を実装（ja / en）
- [x] A-3d. テスト or 目視確認

### A-4. ボタンが押せない理由が出ない
- 対象: `ShelfJoinForm.tsx:182`, `PlanSelector.tsx:245`
- 完了条件: 無効な間、何が足りないかが文字で分かる
- [x] A-4a. 参加フォーム: 未入力・未チェック項目を示すヒント文を追加（`aria-describedby` 付き）
- [x] A-4b. プラン選択: メール未入力時のヒントを追加
- [x] A-4c. ja / en 文言を追加
- [x] A-4d. テスト: 条件ごとに該当ヒントが出る

### A-5. 絵柄選択・プラン選択に「戻る」がない
- 対象: `src/app/style-select/[interviewId]/page.tsx`, `src/app/plan-select/[interviewId]/page.tsx`
- 完了条件: 絵柄→インタビュー、プラン→絵柄へ戻れる（選択内容を保持）
- [x] A-5a. 戻るリンクを両ページに追加（プラン→絵柄は選択中の style を保持）
- [x] A-5b. インタビュー完了済みで戻ったときの挙動を確認（追記不可なので「回答を見る」程度に留めるか判断）
- [x] A-5c. ja / en 文言
- [x] A-5d. テスト or 目視確認

---

## B. 分かりづらい（文言・情報の食い違い）

### B-1. 質問数・所要時間の食い違い
- 対象: `src/messages/*/share.json`（「3〜10問」「3〜5分」）, interview / shelfJoin / funnel の文言
- 正: 基本5問・約3分・最大7問（`constants.ts`）
- [x] B-1a. 文言の残存箇所を grep で洗い出す（「10問」「3〜5分」「3〜10」）
- [x] B-1b. ja / en を実際の値に揃える（定数から埋め込める箇所は定数化）
- [x] B-1c. grep で残存ゼロを確認

### B-2. インタビューの趣旨が「思い出」と「近況」でずれている
- 対象: `src/messages/*/interview.json`（page.title / intro / placeholder）, funnel.json
- [x] B-2a. 方針決定（ブランド通り「思い出」に統一するか、近況ベースを意図しているか）
- [x] B-2b. 見出し・案内・プレースホルダー・プロンプト（`prompts.ts`）の整合を確認
- [x] B-2c. ja / en 修正

### B-3. 「同窓会」決め打ちの文言
- 対象: `shelfView.json`(countdown), `shelfCreate.json`(meta), シェアページ等
- [x] B-3a. 「同窓会」を含む文言を grep で洗い出す
- [x] B-3b. 用途中立の表現へ変更（「イベントまであと○日」等）。LP・meta の同窓会訴求は意図的か確認して除外
- [x] B-3c. ja / en 修正、関連テスト更新

### B-4. ユーザーに見える開発者向け文言
- 対象: `errors.json` の `checkout.stripeModeMismatch`（環境変数名を表示）, `generation.json` の `stageDescription.failed`
- [x] B-4a. `stripeModeMismatch` をユーザー向け文言に（詳細はサーバーログのみ）。ja / en
- [x] B-4b. `stageDescription.failed` を状況が伝わる文言に。ja / en
- [x] B-4c. 他に env 名・内部用語が出る文言がないか grep（`STRIPE_` / `API` / `Cookie` など）
- [x] B-4d. i18n キー整合テストが緑

### B-5. 生成中の世界観（映画の言葉）
- 対象: `generation.json`（projector.*）
- [x] B-5a. 「上映準備中 / フィルム / コマ」を絵本の言葉に置換（意図的な演出なら残す判断も可）
- [x] B-5b. `generation-book-stage.test.ts` の期待文言を更新

### B-6. 一部生成の全額返金メッセージが読めない
- 対象: `GenerationProgress.tsx:73`（1.5 秒で自動遷移）, `book/[bookId]/page.tsx`
- [x] B-6a. partial のときは自動遷移せず、説明＋「絵本を開く」ボタンにする
- [x] B-6b.（6a を選んだため不要。バナー案は採らない） もしくは絵本ページ側に返金済みバナーを表示（どちらかを選ぶ）
- [x] B-6c. テスト: partial で遷移しない / ボタンで遷移

### B-7. 再生成が有料であることを先に伝える
- 対象: `RegenerateCheckoutCard.tsx`, `book.json` の regenerate.*
- [x] B-7a. 「気に入らない？」直下に有料である旨と金額の目安を明記
- [x] B-7b. ja / en 文言

### B-8. その他の文言
- [x] B-8a. 「回答数におすすめ」バッジを自然な文言に（例:「おすすめ」）
- [x] B-8b. 共有ダイアログに「URLを知っている人は誰でも見られる」旨を追記

---

## C. 見づらい・操作しづらい

### C-1. 極小文字（9〜11px）
- 対象: `globals.css`（9px×1, 10px×2, 11px×約10）, `ShelfCreateForm.tsx:655,672`, `ShelfJoinForm.tsx:106`, `ShelfBookGrid.tsx:271`, `ShelfHud.tsx`, `CoverFace.tsx`, `layout.tsx:187`
- 完了条件: 本文・注意書きは最小 12px 以上（装飾的な表紙ブランド表記などは例外として記録）
- [ ] C-1a. 実機（スマホ幅）で該当箇所を撮影して優先度を付ける
- [x] C-1b. 情報を伝える文字（バッジ・注記・フォーム説明）を 12px 以上に
- [x] C-1c. 例外（装飾）をこのファイルに記録
- [x] C-1d. レイアウト崩れがないか目視確認

### C-2. 参加フォームの説明文が密集
- 対象: `ShelfJoinForm.tsx:140-172`
- [x] C-2a. 公開範囲・AI 処理の説明を要点1〜2行＋「詳しく」の折りたたみに整理
- [x] C-2b. 同意チェックの視覚的な分離（名前入力→同意の順が分かる）

### C-3. カスタムプランの入れ子操作要素
- 対象: `PlanSelector.tsx:152-223`（`<button>` 内に `<input type=range>`）
- [x] C-3a. カードを `role="radio"` 相当の非 button 要素にし、スライダーを外に出す
- [x] C-3b. キーボード操作（矢印・Tab）と `aria-checked` をテスト
- [x] C-3c. `plan-selector-i18n.test.tsx` など既存テストが緑

### C-4. 絵柄カードの選択状態
- 対象: `StyleSelector.tsx:106`
- [x] C-4a. `aria-pressed` を追加（選択中カードに視覚以外の手がかり）
- [x] C-4b. テスト

### C-5. `window.confirm()` の置き換え
- 対象: `BookCard.tsx:35`, `ShareEngagementPanel.tsx:209,268`
- [x] C-5a. アプリ内の確認 UI（既存の二段確認パターン）に統一
- [x] C-5b. 削除の文言に「購入済みの絵本も消える」旨を追記（BookCard）
- [x] C-5c. テスト

### C-6. 回答送信中のフォーカスとエラー通知
- 対象: `InterviewChat.tsx`（textarea の `disabled`、エラー div）
- [x] C-6a. 送信中は `readOnly`（または送信完了後にフォーカスを戻す）にしてキーボードを閉じない
- [x] C-6b. エラー表示に `role="alert"` を付与
- [x] C-6c. テスト

---

## D. 実機確認（コード読みでは判断できない項目）

- [x] D-1. 開発サーバー起動（ポート 3000 の競合に注意: memory `port-3000-contention`）
- [ ] D-2. スマホ幅（375px）で LP → 棚作成 → 参加 → インタビュー → 絵柄 → プラン を撮影
- [ ] D-3. 文字サイズ・コントラスト・タップ領域（44px 未満）を記録
- [ ] D-4. 結果を C-1 の優先度に反映

---

## E. 完了ゲート

- [x] E-1. `npx tsc --noEmit` エラー 0
- [x] E-2. `npm run lint` エラー 0
- [x] E-3. `node node_modules/vitest/vitest.mjs run` 全緑（既存の失敗は事前に分けて記録）
- [x] E-4. ja / en の i18n キーが揃っている（既存の整合テスト）
- [ ] E-5. 新規コンテキストの code-reviewer で敵対的レビュー → CONFIRMED を修正
- [x] E-6. 変更を Deviations 付きで報告

## 推奨する着手順

1. A-1 → A-2（小さく安全）
2. A-4 → A-5
3. B-1 → B-4（文言の一括修正）
4. B-6, B-7 → A-3（要方針決定）
5. C 系 → D（実機確認）→ E

## Deviations（実装中の逸脱ログ）

- A-4: 参加フォームは「あと必要なこと：…」の一覧、プラン選択はメール未入力ヒントを表示。RED を先に確認せず実装後にテストを書いた（新規文言のためテストは修正前なら必ず失敗する内容）。
- A-5: 戻る先は、絵柄選択→`/interview/{id}`（完了済みでも回答とスタイル選択への導線が表示されることをページ実装で確認）、プラン選択→`/style-select/{id}?style=…`。選択の復元のため `StyleSelector` に `initialStyle` を追加し、不正な `?style=` は無視する。`FunnelBackLink` は同期コンポーネントにし、翻訳は親のサーバーページから渡す（async だと `renderToStaticMarkup` でテストできないため）。
- A-2: 除名ボタンが 2D グリッド（`ShelfBookGrid`）と 3D HUD（`ShelfHud`）の2箇所にあったため、共通の `RemoveBookButton` を新設して両方に適用した（キュー記載は前者のみ）。3D 側の専用テストは追加していない（既存の `shelf3d-experience` は緑）。
- B-1: 質問数・所要時間は「基本5問・約3分」に統一（share.json の ja/en・LP の Sections.tsx・テスト期待値）。`grep "3〜10|3〜5分|3–10|3–5 minute"` は残存ゼロ。generation.json の「あと2〜5分」は生成待ち時間で別物のため対象外。
- B-3: 本棚のカウントダウン（shelfView）と shelfPack(en) を用途中立に変更。`meta.json` と `shelfCreate.json` の「同窓会」は SEO・LP 訴求として意図的なので残した（要判断: ブランドを同窓会に限定するか）。
- B-4: `stripeModeMismatch` は利用者向けの文言にし、原因（env 名）は `console.error` でサーバーログのみに出す。`stageDescription.failed` は「生成が止まりました。お支払いは自動で返金されます」に。B-4c の grep で他に env 名の露出はなし（Cookie は復元の説明で正当）。
- 進め方の逸脱: 作業フォルダに他の未コミット変更（生成中の画面まわり＝B-5 相当）があるため、マージ済み main から別 worktree（`fix/ux-queue-b` ブランチ）を切って B-1/B-3/B-4 を実施した。generation.json は B-5 の未コミット変更と衝突しうる。
- B-6: `GenerationBookStage` は完了・失敗の段階で説明文を出さない（`status === "active" && !isTerminal`）ため、遷移を止めるだけでは返金の説明が見えない。説明枠とボタンは `GenerationProgress` 側に置いた（`GenerationBookStage` は B-5 の未コミット変更があるので触らない）。
- B-7: 金額の目安は料金表の最安値から求める（価格を変えても文言がずれない）。
- B-2: 方針は「卒業してどんな人生をたどったか・今何をしているか」（2026-09-30 ユーザー決定）。インタビュー画面・参加案内・LINE 文言・`prompts.ts` の質問生成（5テーマを「卒業のあとの一歩／歩んできた道／その頃の一場面／今の暮らし／これから」に組み替え）・表紙プロンプトを揃えた。従来のテストは「近況重視・『転機』を含めない」を固定していたので、決定に合わせて期待値を更新した。本の本文生成プロンプトとモデレーション文言は「近況や思い出」のままで問題ないため触っていない。`meta.json`(ja) の説明文も「参加者の卒業後の歩み」に。
- 2026-10-02: `fix/ux-queue-b` の差分を現在の作業ツリーに取り込んだ。元から未コミット変更があるファイルは上書きせず、翻訳キーを手で統合した。ブランチのコミット自体はまだ現在のブランチへ統合していない。
- A-3: LINE 内ブラウザから Safari への実機移行は未検証。コード上、購入前のインタビュー権限はブラウザの所有 cookie に依存し、メール復元は個別決済済みの絵本に限る（まとめ払いの参加者は対象外）。この制約を参加ページとプラン選択に ja/en で明示した。A-3a は実機確認まで未完了のままにする。
- C-1: 9〜11px の CSS 指定と情報を伝えるバッジ・注記を 12px 以上に変更。例外は `CoverFace` の装飾的な表紙ブランド表記（10px）と LP の縮小モック内の文字。375px の LP・本棚作成・参加ページをブラウザで確認し、ヘッダーの横はみ出しを直した。絵柄以降と実機端末での確認は D-2 とともに未完了。
- C-3: カスタムプランの選択部分を `role="radio"` の非 button 要素にし、range を兄弟要素へ移した。全プランを `radiogroup` に含め、矢印キーで選択・フォーカスを移す。テストは `aria-checked`、矢印キー、Tab 対象の DOM 順を確認した。
- C-5: `BookCard` と共有ページのコメント削除・通報をページ内の二段確認へ変更。キャンセル時に API が呼ばれないことをテストした。
- E: `npm run lint`（`tsc --noEmit`）成功、Vitest は `--maxWorkers=4` で 153 ファイル・1294 テスト成功、Next.js の本番ビルド成功。Cloudflare Worker ビルドは Windows sandbox の `open-next.config.ts` 解決時にアクセス拒否で未検証。本番 preflight は Wrangler の Windows keyring パッケージ不足で認証前に停止した。ステージング E2E は既存の開発サーバーが `Jest worker encountered 2 child process exceptions` を返し、絵柄ページ以降の実画面確認ができなかった。リリース証跡は `docs/operations/external-release-evidence.md` に追記した。
- Stripe の接続アプリでアカウント一覧を確認しようとしたが、認証要求が繰り返し返り、ライブ webhook 等の最新設定は読めなかった。`external-release-evidence.md` にある未完了項目の状態は変えていない。
- 2026-10-02 追加の画面確認: ローカル D1 の一時データでインタビュー→絵柄→プラン、参加ページを 375px のブラウザ viewport で表示。いずれも `document.documentElement.scrollWidth` は 360px（viewport 375px）で横はみ出しなし。絵柄選択からプランへの遷移・選択状態も確認。LP・棚作成は前回確認済み。ただし実機端末で一連の操作・撮影は未実施のため D-2 は未完了。
- 同じ 375px 確認で、ヘッダーのブランドリンク 30px、ライブラリ 36px、言語切替 24px、戻るリンク 20px、カスタムページ数スライダー 4px、参加フォームの同意ラベル各 40px だった。主要操作は各 44px 以上に広げ、修正後のプラン画面でヘッダー各 44px・戻るリンク 44px・スライダー 44px、参加画面で同意ラベルと詳細リンク各 44px を測定。375px と 320px で横はみ出しなし。320px ではステップ表示が折り返す。利用規約など文中・フッターのリンクには 44px 未満が残るため D-3 は未完了。
- 追加修正後の `npm run lint` と関連 Vitest 4 ファイル・25 テストは成功。権限付きのローカル実行で OpenNext の staging Worker ビルドも成功し、`.open-next/worker.js` を生成した。Cloudflare staging preflight は認証・D1/R2・secret 名・migration をすべて通過。本番 preflight は本番 Worker が未作成のため `secret list` で停止した（D1/R2 までは確認）。現作業ツリーにはキュー外の既存未コミット変更も混在しており、ステージング・本番へのデプロイは未実施。
- 2026-10-02 Computer Use 確認: ローカルアプリを 375px viewport のブラウザで操作し、[LP](screenshots/ux-2026-10-02/01-lp-375.jpg) → [棚作成](screenshots/ux-2026-10-02/02-shelf-create-375.jpg) → [参加](screenshots/ux-2026-10-02/03-join-375.jpg) → [インタビュー](screenshots/ux-2026-10-02/04-interview-375.jpg) → [絵柄](screenshots/ux-2026-10-02/05-style-select-375.jpg) → [プラン](screenshots/ux-2026-10-02/06-plan-select-375.jpg) を撮影した。棚作成と参加は利用規約同意を伴う送信を行わず、後続画面はローカル D1 の一時データから表示した。絵柄選択・プラン変更・カスタムページ数スライダーは操作し、選択状態と料金更新を確認した。実際のスマホ端末・LINE 内ブラウザ・Safari の操作は未実施なので D-2 と A-3a は未完了。
- 別ブラウザの Edge から同じ購入前プラン URL を開くと [404 案内](screenshots/ux-2026-10-02/07-cross-browser-no-owner.jpg) を表示した。所有 Cookie がブラウザをまたがない挙動の PC 上の確認であり、LINE→Safari の実機確認には代わらない。購入画面の注記は実測で 12px / 約 4.04:1 と低かったため、色を `ink-2` に統一した。[修正後の画面](screenshots/ux-2026-10-02/08-plan-contrast-updated.jpg) は文字色 `rgb(74,66,57)`、背景 `rgb(253,250,243)`、計算上約 9.46:1。`npm run lint` と関連 Vitest 2 ファイル・17 テストは成功。本文中・フッターの 44px 未満のリンクと実機測定が残るため D-3 は未完了。
- 2026-10-02 コミット前の再検証: `npm run lint`、Vitest 153 ファイル・1294 テスト、Next.js 本番ビルド、OpenNext staging Worker ビルドが成功。`e2e/release-flows.spec.ts` はインストール済み Chrome を指定して 5 件成功・1 件スキップ（メール復元テストは `E2E_DEV_LOG` 未指定）。Worker ビルドは稼働中のローカル開発サーバーが `.open-next` を保持していたため一度停止し、サーバー停止後の再実行で成功した。
