# セキュリティ指摘の修正・リリース記録（2026-10-04）

対象: ユーザー提供の Security Review: omoide-ehon（基準 7f96c933、報告2件）。全ソースの再監査を完了したという意味ではない。

## 優先順位と対応

| 順位 | 指摘・作業 | 対応 |
| --- | --- | --- |
| 1 | Medium: 古い静的画像が共有制御を迂回 | public/books の106ファイルを storage/legacy-public/books へバイト保持で退避。Workerが /books と /interviews の旧静的URLを遮断。Nextローカルにも遮断を追加。保存キーなしの旧imagePathは移行まで非表示。ビルド・deploy・upload・preflightで公開画像ディレクトリの残存を拒否。 |
| 2 | Low: メール変更で部分返金制限を迂回 | ユーザー選択に従い通常購入の部分生成返金を手動審査へ変更。メールに依存しない。まとめ払いは既存のパック単位上限、生成全体の失敗は既存の自動返金を維持。 |
| 3 | 再配信で手動審査を迂回する副経路 | 部分生成の作り直しをpartialで確定し、元の完成本をlatestのまま保持。重複キュー・強制失敗でも審査待ちを自動返金しない回帰テストを追加。 |
| 4 | 審査待ちの取りこぼし・案内の整合 | 3日以上の審査待ちも日次manualRequiredと警告に残す。一覧スクリプト・D1照会SQL・日英表示・運用手順を更新。退避したプレビューも削除対象に含める。 |
| 5 | リリース検証・依存更新 | 互換範囲のnpm audit fix、OpenNextに必要なesbuildを明示的な開発依存に追加。型・全テスト・Workerビルド・配布物検査・実環境preflightを実行。 |

画像は削除せず保持した。退避スクリプトは既存コピーの内容が異なる場合やシンボリックリンクで停止する。Cloudflareで旧画像を使うには正しいcanonicalキーに対応した非公開R2移行が必要。storage/legacy-publicを公開物へアップロードしてはならない。

## 検証

- 全Vitest: 154ファイル、1,313件成功。
- TypeScript: 成功。
- git diff --check: 成功。
- Next.js 16.3.6 / OpenNext Cloudflare 1.20.2: 本番・staging両方のWorkerビルド成功。
- public と .open-next/assets に books/interviews ディレクトリなし。
- 修正差分の独立レビュー: 重大な未解決指摘なし。検出されたキュー再配信の迂回とプレビュー削除漏れは修正・再レビュー済み。
- staging preflight: 認証アカウント、D1/R2名・ID、必要Secret名、未適用migrationなしを確認。
- スキーマ変更なし。この修正に追加DBマイグレーションは不要。

## 公開状況

- ユーザー判断: 先にステージングまで仕上げ、本番設定は後から登録する。
- staging URL: https://omoide-ehon-staging.globalbunny.workers.dev/
- ロールバック先（反映前のactive version）: db03f4cf-7e37-4a88-b34b-7ee12d445619。ただし旧版には今回のセキュリティ修正がないため、画像遮断を別途維持する必要がある。
- 新しいactive version: 455d1400-0b44-406e-8e0b-3fe896820cb6。--keep-varsで既存Secretを保持して反映済み。
- HTTPS smoke: /、/en、/legal、/legal/privacy、/support は200。/books/security-probe/page.png、/%62ooks/security-probe/page.png、/books%2fsecurity-probe%2fpage.png、/interviews/security-probe/previews/image.png、/api/internal/book-generation は404 / Cache-Control: no-store。匿名cronは401、合成IDの画像APIは404。トップのCSP・HSTS・nosniff・frame・referrer・permissionsヘッダーを確認。
- この版で実際の購入・Gemini生成・手動返金は再実行していない。返金変更は回帰テストで検証し、live Stripeの設定・実決済確認は本番再開条件として残す。

本番preflightはD1/R2確認まで成功したが、認証中アカウントに本番Worker omoide-ehon が存在せず、Secret一覧で停止した。手元はStripe test設定で、RESEND_API_KEY / EMAIL_FROM / SUPPORT_MONITORING_OWNER が未設定。本番へデプロイしていない。

## 残る依存警告（期限付き追跡）

再確認期限: 2026-10-11。担当: 開発・リリース担当。

- [braces の深いパターンによるスタック枯渇](https://github.com/advisories/GHSA-vfj7-8cjw-p6xm): Tailwind 3のchokidar/micromatch/fast-glob経由の開発用依存。入力globはtailwind.config.ts内の固定パターン。顧客入力がこのビルド処理へ到達する経路はなく、Worker成果物に当該ライブラリは確認されない。npmの自動修正にはTailwind 4への破壊的変更が必要なため、別途移行を検証する。
- [deepmerge-ts の循環オブジェクトによるスタック枯渇](https://github.com/advisories/GHSA-ggr8-5vv4-36mx): Prisma CLIの@prisma/config経由。アプリはPrisma WASMクライアントとD1アダプターを使用。成果物内の@prisma/configはPrismaパッケージ情報の文字列であり、deepmerge-tsの実行処理は確認されない。通常JSONは循環参照を表現できず、CLI設定へ顧客入力を渡す経路もない。Prismaの互換性を確認して更新する。
- esbuildの警告は開発用ビルド依存。OpenNextの公開処理は生成されたWorkerを使い、顧客がesbuild開発サーバーへ接続する構成はない。

npm auditがゼロになったとは扱わない。強制的なTailwind/Prisma変更を今回の修正へ混在させていない。

## 本番再開手順

1. Cloudflare productionでlive StripeのSecret Key・Webhook Secret・Price3種、Resend、メール送信元、監視担当、法定表示、独立した署名Secretを登録する。秘密値をチャット・Git・ログへ貼らない。
2. 新規Workerの初期登録はドメインへトラフィックを向ける前に行う。既存stagingの秘密値を本番署名鍵として流用しない。
3. 本番用NEXT_PUBLIC_BASE_URL / NEXT_PUBLIC_SITE_URLを https://omoidana.com にして npm run build:worker:production。
4. npm run release:preflight:production -- --account-id 64a7afb6120cc316b618480f4a17cc21 --domain https://omoidana.com。
5. docs/operations/cloudflare-deployment.md のバックアップ・復元・監視・Stripe本番設定の条件を確認し、npm run deploy:production。
6. HTTPSでトップ・法定表示、旧静的URLの404/no-store、非所有者画像404、共有失効、返金審査アラートを確認する。実決済の検証はstagingのテストStripeで行い、本番で障害注入しない。

確認用の設定・手順は docs/operations/refund-recovery-runbook.md と partial-refund-staging-check.md にある。
