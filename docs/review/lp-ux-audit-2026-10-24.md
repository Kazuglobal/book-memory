# LP操作監査・実装指示（2026-10-24）

## 制作プロンプト

おもいだなの実際のLPと本棚作成導線を、初めて訪れる幹事・参加者として操作する。PCとスマートフォン、日本語と英語で、表示の欠け、操作不能、入力の誤動作、状態の伝わりにくさを調べる。再現した問題を優先し、生成りの背景・明朝体・コーラル色の既存デザインを保って修正する。修正後は同じ操作を再検証する。

## 範囲と承認

- ユーザーは改善画像の承認省略、既存デザインに沿った修正、Playwrightによるローカル確認を承認済み。
- origin/main `8cd8afc` を基にした隔離ブランチ `codex/lp-ux-audit`。元の作業場所の競合には触れない。
- ローカル実アプリ `http://127.0.0.1:3100`。公開URLは最初の接続でDNS解決に失敗。公開状態とは区別する。
- ローカルD1に `LOCAL-AUDIT-` の本棚のみ作成。AI生成・決済・外部送信・本番公開は対象外。
- 証拠は `scratch/lp-audit-2026-10-23/`（ローカル保存、Git対象外）。

## 再現結果と修正順序

|優先度|対象・再現手順|観測と影響|証拠|
|---|---|---|---|
|High|390pxでLPを開き、言語や料金へ移動|ヘッダーの全ナビゲーションと言語ボタンが消える。英語への切替不可|before-mobile.png / before-desktop.png|
|High|390pxで料金のカスタムを選ぶ|料金カード右端が画面外に切れる。rangeがbutton内に入っている|before-plans.png|
|Medium|見本コメントに「変換中」を入力し、isComposing=trueのEnterを送る|変換確定だけで投稿され入力が空になる。送信ボタンの名前も「↑」のみ|before-share.png|
|Medium|FAQ先頭を閉じ、アクセシビリティツリーを見る|閉じた回答もすべて読み上げ対象に残る|before-faq.png とブラウザ実行結果|
|Low|英語LPの見本をページ送りする|前後ボタンの読み上げ名が日本語、見開きボタンはleaf 0表記|before-en-book-labels.png とブラウザ実行結果|
|Low|英語LPを320pxで表示|ヒーローの紹介文が改行するとインライン要素の上下罫線が文字に重なる|after-en-320-header.png（この追加修正前）|

## 実装指示

1. NavとCSS: モバイルでセクションリンクと言語選択を利用可能にする。日本語／Englishのアクセシブル名と選択状態を追加。既存CTAを維持。
2. PricingとCSS: 料金カードは狭い画面で1列にし、カスタム選択ボタンとページ数rangeを兄弟要素に分離。選択状態をaria-pressedで通知。
3. Share: IME変換中・keyCode229のEnterでは投稿しない。入力ラベル、送信ラベル、空入力無効、フォーカス表示を追加。長い単語の折返しとflexの最小幅を調整。
4. FAQ: 回答にhiddenを使用し、aria-controlsとIDで紐付け。固定200pxの制限を除く。
5. Book: 既存localeに従って前後・見開き操作ラベルを翻訳し、見開き選択状態を通知する。
6. Heroの紹介文のspanをblockにし、改行時も罫線が文章全体の上下に配置されるようにする。

## 受入条件

- 320/390/1440px、日本語・英語でナビゲーションと料金が画面内に収まる。
- 言語切替がURLと表示に反映される。カスタムの矢印キーで価格が変わる。
- 変換確定で投稿せず、通常Enterでは1件追加。閉じたFAQ回答は読み上げ対象外。
- 本棚作成の空入力無効、通信エラー表示、入力保持、再試行成功、招待・本棚への遷移を確認。
- 関連コンポーネントテスト・型チェック・差分検査とブラウザ再検証。

## 確認済みの既存正常動作

- 見本の前後ページ操作。
- 本棚作成: 空欄時は無効。ローカルで503を1回注入し、エラー案内と入力保持を確認。次の実リクエストでローカルD1への作成成功（create-mobile-error.png / create-mobile-success.png）。

## 最終検証

### 実装・操作確認

上記6点を修正。新しい依存関係、API、DBスキーマの変更はない。

|対象|操作と結果|証拠|
|---|---|---|
|日本語LP|320/390/768/1440pxでナビと全料金カードが画面内。料金リンク→カスタム選択→矢印キーで13→14ページに更新|after-mobile.png / after-desktop.png / after-plans.png|
|英語LP|ヘッダーEnglishで/enへ移動、html lang=en。320pxで30ページ・¥9,380が欠けずに表示。日本語ボタンで/とlang=jaへ復帰|after-en-320-header.png / after-en-320-plans.png|
|英語ヒーロー|320pxで2行になる紹介文を1つのblockに収め、上下罫線と文字の重なりを解消。日本語PC表示も確認|final-en-320-header.png|
|見本コメント|isComposing=trueのEnterで入力保持、通常Enterで1件追加。英語Send commentでも1件追加。長い英数字が枠内で折り返す|after-share.png|
|FAQ|全閉じ状態のアクセシビリティツリーに回答が含まれない。別の質問を開いて回答を確認|after-faq.png|
|見本の本|英語のNext page / Previous page / Go to spread 1を操作。先頭ではPrevious pageが無効|after-en-book-controls.png|
|本棚作成|PCとスマホでローカル作成成功。スマホでは503を1回注入→入力保持→実API再試行成功。PCではQR展開・本棚を見るタブ・本棚を開くまで確認|create-mobile-error.png / create-mobile-success.png / create-desktop-success.png|
|本棚・参加|空の本棚→参加リンク→名前と2つの同意で開始ボタン有効→本棚に戻る。インタビュー送信は実行しない|shelf-desktop-empty.png / shelf-mobile-empty.png / join-desktop-ready.png / join-mobile-ready.png|
|動きを減らす|prefers-reduced-motion: reduceでCSS transition-durationが0.001msに短縮。既存reduced-motionテストも成功|ブラウザ評価・lp-reduced-motion.test.tsx|

コードレビューで選択中カスタムカード内のフォーカス枠のコントラスト不足を指摘され、明色枠へ修正。after-plans.pngで視認性を確認。

### 自動検証

- Vitest: 7ファイル、33テスト成功。lp-interactions / lp-book-controls / lp-sample-note / shelf-create-form / lp-reduced-motion / lp-hero-shelf / lp-landing-shelf3d。
- TypeScript: `tsc --noEmit` 成功（lintスクリプトも同じ型検査を参照）。
- `git diff --check` 成功。
- 初回のテストはサンドボックス一時ファイルのrename EPERMで開始不能。承認済みの通常実行環境に切り替え、上記テストを実行。
- `next build --webpack` 成功（exit 0、35件の静的生成完了）。ネットワークのECONNRESET/socket hang upのリトライ後に完了。既存Next Edge Runtimeのprocess.cwd使用とnext-intlのキャッシュ解析警告あり。最後のヒーローCSSの1行追加はこのビルドのコンパイル後のため、開発サーバー上で表示・計算済みスタイル・日英切替を追加確認した。
- レビュー担当による再レビュー完了、追加の修正指摘なし。

### 限界・残件

- 公開LPは再試行でもERR_NAME_NOT_RESOLVED。この環境から公開サイトの正常性や反映状況を保証できない。
- 決済・AI生成・外部メッセージ送信・本番データは検証対象外。実機Safariやスクリーンリーダーでの音声確認は未実施（Chromiumのレイアウト／アクセシビリティツリーで確認）。
- 既存Three.jsおよびNext middlewareの非推奨警告は未変更。今回の操作中、意図した503以外に新しい実行時エラーは観測していない。
- 元のmain作業場所の依存関係競合は未変更。隔離環境のローカルD1に本棚2件を作成。コミット・push・本番公開は実行していない。
- 開発サーバーが自動作成したAGENTS.md / CLAUDE.mdは今回の製品変更には含めない。
