# 価格改定・無料ミニ絵本のレビュー修正キュー (2026-12-02)

対象: コミット `e841850` のレビュー指摘。ブランチ `feat/cloudflare-email-service`(未 push)。
1件ずつ「失敗するテスト → 修正 → 型チェックとテスト → コミット」で進める。push・デプロイはしない。

## キュー

| ID | 重大度 | 内容 | 主な対象 | 完了条件 | 状態 | コミット |
|----|--------|------|----------|----------|------|----------|
| 1 | Important | 無料版を作ると前払いシートが使えなくなる | `api/books/free`、`plan-select`、`shelfJoin.json` | 空き席がある間は無料版が画面にも API にも出ない | 済 | 3fbed5f |
| 2 | Important | 無料版の開始失敗で `pending` が残り詰まる | `processPayment.ts`、`pendingCheckout.ts` | 失敗直後に `failed` になる。取り残しは5分後に解除される | 済 | 842af36 |
| 3 | Important | 有料本が注文より少ないページで完成する | `geminiText.ts` | 注文のページ数に満たなければ生成失敗 | 済 | 5471d16 |
| 4・5 | Important | Turnstile の鍵なしでデプロイできる / サイトキーがビルド時に固定される | `turnstile.ts`、`wrangler.jsonc`、preflight | 変数名が `TURNSTILE_SITE_KEY`。staging・本番の必須一覧にある。本番は起動時に空を拒否 | 済 | e40a20a |
| 6 | Important | プライバシーポリシーが実装と合わない | `privacyContent.tsx` | 日英とも表紙プレビューを削除し、Turnstile を記載 | 済 | 343f409 |
| 7 | Nit | 「2枚の絵を引き継ぐ」が無条件の約束 | messages、LP | 引き継げない条件を文言に書く | 済 | 13bd043 |
| 8 | Nit | 無料本が返金審査の一覧と警告に混ざる | `list-stuck-refunds.mjs`、runbook、本の削除 API | 無料本が除外される | 済 | d2ea702 |
| 9 | Nit | Turnstile が読み込めないと無言 | `TurnstileWidget.tsx`、`FreeBookCard.tsx` | 読み込み失敗で案内が出て、成功で消える | 済 | 63ce37c |
| 10 | 未確認項目 | IPv6 が百分率エンコードのまま siteverify に送られる | `api/books/free` | 生の IP を送る | 済 | b292038 |
| 11 | Nit(修正の再レビュー) | 1 の判定が本棚全体の空き席だけを見ていて、席を使えない参加者からも無料版が消える | `shelfPackEligibility.ts`、`api/books/free`、`plan-select`、redeem | redeem と同じ判定(このインタビュー・このブラウザで未使用)を3か所で共有 | 済 | d76e2d2 |
| 12 | Nit(修正の再レビュー) | プライバシーポリシーの Cloudflare 送信時点が実装と違う | `privacyContent.tsx` | 「欄の表示時に確認が始まる」と日英で書く | 済 | d8e6130 |
| 13 | 修正の再レビュー | ローカル用テンプレートの変数名が旧名のまま | `.env.example` | `TURNSTILE_SITE_KEY` に改名(中身は開かず `sed` で置換) | 済 | (このコミット) |

## 逸脱 (Deviations)

- 11 では、再レビューが挙げた「その日の有料 AI 枠が足りない」を判定に入れなかった。枠は翌日に戻るが、その間に無料本を作ると席に二度と届かなくなる(1 と同じ問題)。席のカードを出したまま、押すと「時間をおいて」と案内する現状のほうが損がない。

## 今回は直さないもの

- (Pre-existing) アップグレード後に最新の本を削除すると、そのインタビューで買えなくなる(`pendingCheckout.ts` `resolvePaidPayment`)。
- (Pre-existing) `shelf-archive.test.tsx` で未処理エラーが出る。
- (Pre-existing) まとめ払いシートの ¥0 `pending` も、本の作成前に失敗すると残る。
- 無料版を作った**後で**幹事がパックを買った場合、その参加者は無料本を削除しないと席を使えない。席でのアップグレードは D1 トリガーと `isLatest` 索引の変更が要るため、仕様の判断待ち。
- 言語を切り替えてアップグレードすると日英が混ざる。無料本の言語を保存する列が要る。

## 検証結果

修正前(`e841850`): `tsc --noEmit` エラー0、`vitest run` 200ファイル・1687件合格、未処理エラー28件。

各項目のあと: `tsc --noEmit` エラー0、`vitest run` 全件合格(項目ごとに件数が増え、最後は 201ファイル・1703件)。未処理エラー28件は修正前と同じで、`shelf-archive.test.tsx`(21)と `owner-book-view.test.tsx`(7)から出ている。どちらもこの修正では触っていない。
全項目のあと: `npm run build` 成功(終了コード0)。
修正の再レビュー(別コンテキスト、e841850..b292038): Important 0 / Nit 2。11・12 で対応。
11・12 のあと: `tsc --noEmit` エラー0、`vitest run` 202ファイル・1708件合格(未処理エラー28件は同じ2ファイル)。
