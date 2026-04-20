# 絵本らしい表紙・リアル見開き・共有本棚 実装計画

## Summary

共有本棚、再生成決済、見開き BookViewer、専用表紙 UI までの本実装は完了した。
この計画書は実装中の詳細タスク管理用途を終えたため、完了済みの粒度の細かい手順は削除し、
今後の未実装項目だけを残す。

## Status

### 2026-04-11 完了済み

- Prisma スキーマ変更と migration
- `Shelf` / `ShelfBook` を使った共有本棚モデル
- shelf create / join / public shelf API
- interview の shelf 参加対応
- regenerate checkout / webhook / payment processing
- Gemini style anchor による画像一貫性改善
- 生成完了時の shelf 自動追加と regenerate 成功時の差し替え
- `/shelf/new` / `/join/[joinToken]` / `/shelf/[shareUuid]`
- `/library` の棚表示
- `BookViewer` の見開き UI と表紙 UI
- `failed` 本の非公開化と一覧導線からの除外
- 自動テストと手動 QA の実施

### 検証済み

- `npx tsc --noEmit`
- `npm run build`
- `npx vitest run`
- 手動ブラウザ QA
  - 初回購入フロー
  - shelf 作成 -> join -> 決済 -> 生成 -> public shelf 反映
  - regenerate 成功時の差し替え
  - regenerate 失敗時の refund と旧版維持
  - desktop 見開き / mobile 単ページ fallback
  - 旧 share URL の継続表示

## Remaining Work

### Future-1: `/shelf/new` と `/api/shelves` のレートリミット

- 背景: 認証なしで本棚を作成できるため、スパムで SQLite ファイルが肥大する余地がある
- 現状: `src/lib/rateLimit.ts` は存在し、棚作成 API でも基本レートリミットは導入済み
- 残タスク:
  - `/shelf/new` UI 側のエラー表示をレートリミット前提でさらに整える
  - 必要なら識別子戦略を IP 以外も含めて見直す
  - 運用上必要なら監査ログや計測ポイントを追加する

### Future-2: ドキュメントの最終アーカイブ整理

- `docs/issues/2026-04-10-picture-book-shelf/` は実装当時の issue 分解として残している
- 必要に応じて以下を別途判断する:
  - 参照価値が高いので残す
  - 完了済みとして `docs/archive/` へ移す
  - 再利用しないなら削除する

## Notes

- 実装当時の詳細タスク分解、Issue テンプレート、起票自動化メモはこの plan から削除した
- 詳細な手動検証結果は `docs/stripe-local-testing.md` を参照する
