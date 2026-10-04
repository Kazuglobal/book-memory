# partial（一部の挿絵が未生成）手動審査・枠返却のステージング確認手順

2026-09-25。単体テストは部品ごとの確認までで、本番と同じ経路（D1・キューのチャンク実行・Stripe 返金）は通っていない。
リリース前に、ステージングで画像生成を**意図的に失敗させて**通しで確かめる。

- 対象: `omoide-ehon-staging`（Stripe サンドボックス `sk_test_`、テストカード `4242 4242 4242 4242`）
- 本番では実行しない。故障注入は `DEPLOYMENT_TIER=staging` のときだけ効き、本番 Worker はこの変数が設定されていると起動を拒否する（`cloudflareRuntimeConfig.ts`）。

## 0. 準備

1. このブランチをステージングへデプロイする（D1 マイグレーションは不要。スキーマ変更なし）:
   `npm run deploy:staging`
2. 故障注入を有効にする（`--keep-vars` のデプロイでは消えない Secret として置く）:
   `npx wrangler secret put STAGING_FORCE_IMAGE_FAILURE_PAGES --env staging` → 値 `1`
   （0 始まりのページ番号。`0,2` のように複数指定も可。1 ページ目を失敗させると後続の参照画像が無くなるので、確認には `1` が無難）
3. ログを見ながら試す: `npx wrangler tail --env staging --format pretty`

## 1. 通常購入（Stripe 返金）

1. 本棚を作成 → 参加（利用規約チェック）→ インタビュー 3 問 → 水彩 → ライトプラン（4 ページ）→ テストカードで決済
2. 期待する結果:
   - 約 1〜2 分で絵本が開く。生成画面に「通常購入の返金は内容を確認して対応します」
   - 失敗させたページはプレースホルダー、他のページは通常の絵
   - Stripe サンドボックスで該当 Payment は**返金されず審査待ち**になる
   - ログ: `[FAULT_INJECTION] forced image failure for pageIndex=1` → `[ALERT][partial_refund_review] paymentId=`
3. D1 確認（読み取りのみ）:
   ```
   npx wrangler d1 execute omoide-ehon-staging-db --env staging --remote --command \
     "SELECT p.id, p.status AS payment, b.status AS book, b.isLatest FROM Payment p JOIN Book b ON b.id=p.bookId ORDER BY p.createdAt DESC LIMIT 3"
   ```
   期待: `payment=paid`, `book=partial`, `isLatest=1`
4. ページ行: `SELECT pageIndex, imageStatus FROM Page WHERE bookId='<bookId>' ORDER BY pageIndex` → 1 ページ目のみ `failed`

## 2. チャンク実行（5 ページ以上）

キューは 3 ページずつのチャンクで処理する。**最終チャンクより前のチャンクの失敗**を拾えることを確かめる。

1. 変数を `1`（最初のチャンク内）にしたまま、スタンダード（6 ページ）またはカスタム 13 ページで購入
2. 期待: 最終チャンクは全ページ成功でも、本は `partial`・決済は `paid`（手動審査）（ページ行を正としているため）

## 3. まとめ払い（シート返却）

1. 幹事でパック購入（2 席）→ 参加者が同じ変数のまま席を使って絵本を作る
2. 期待: 絵本は `partial`、パックの残席が 1 に戻る（`SELECT seatsTotal, seatsUsed FROM ShelfPack ...`）
3. 同じインタビューで席をもう一度使おうとする → 新しい席は消費されず、その本へ案内される

## 4. 再生成（元の本が残る）

1. 完成済みの本（変数を消して作ったもの）から「作り直し」を購入し、変数を `1` にして生成
2. 期待: 元の本が `isLatest=1` のまま残り、新しい本は `partial`（latest へ昇格しない）、決済は `paid`（手動審査）（本棚の並びも元のまま）

## 5. 返金の上限

通常購入はメールを変えても初回からすべて手動審査になる。

1. 別メールで複数回購入し、すべて paid のまま [ALERT][partial_refund_review] が出ること。
2. 日次スイープを実行しても自動返金されないこと。3日以上前の保留も manualRequired に含まれること。
3. 部分生成の作り直しをキューに再配信し、最終失敗処理を再実行しても paid を維持し、元の本が最新のままであること。
4. まとめ払いの席は10件まで枠返却、11件目から審査待ちであること。
5. 正当な不具合は運用手順に従って手動返金し、StripeとD1を照合する。

## 6. 復旧メール

1. 通常購入で partial・審査待ちまたは返金済みになった本のメールで `/recover` を試す → 復旧リンクが届き、その本が開ける
2. まとめ払いの席で作った本は、幹事のメールでは復旧できない（`shelfPackId` のある決済は対象外）

## 7. 後片付け（必須）

1. `npx wrangler secret delete STAGING_FORCE_IMAGE_FAILURE_PAGES --env staging`
2. 通常購入を 1 回行い、`[FAULT_INJECTION]` が出ず、絵本が `completed`・決済が `paid` のままであること
3. 手動返金した決済がある場合は Stripe 側と D1 の状態が合っていること

## 結果の記録

`docs/review/assessment-2026-09-02.md` の「partial の自動返金」節に、実施日・ステージングのバージョン・各手順の結果を追記する。

### 実施記録
- 2026-09-27: staging バージョン `1f775bf4` で §1〜§7 を実施し、すべて期待どおり。結果の表は `docs/review/release-fix-queue-2026-09-27.md` の §11 にある。
- §3 の前提: Stripe の webhook エンドポイントが登録済みであること（まとめ払いは webhook だけで paid になる）。2026-09-27 時点では staging に未登録だったので、登録してから実施した。
- §6: staging では console メールドライバが本文を伏せるため、リンクは取り出せない。RecoveryToken 行ができることで確認し、リンクの踏み込みはローカル e2e（`e2e/release-flows.spec.ts`）で確認する。
- Gemini の日次上限（staging は 100）に注意する。購入を約 10 回確認すると上限に届き、コメント判定などが 503 になる。

