# 機能仕様書: 同窓会本棚 UI改善7点

| 項目 | 値 |
|------|-----|
| 機能名 | `ui-improvements-reunion` |
| 作成日 | 2026-06-11 |
| 元ドキュメント | docs/plans/ux-improvement-reunion-roadmap.md セクション1 |

---

# Part 1: 仕様(レビュー対象)

## やりたいこと

同窓会の共有本棚を「人が主役の生きた名簿」として機能させるため、閲覧・本棚・参加の3画面のUIを7点改善する。

## 現状と変更後

| # | 今 | 変更後 |
|---|----|--------|
| 1 | 絵本を読む画面で誰の絵本か分からない | 「○○さんのおもいで」とアバター、「3冊目 / 全12冊」を表示 |
| 2 | 本棚が横1行スクロールで人数が増えると探せない | グリッド表示(スマホ2列/PC4列)+「新着順/名前順」並び替え |
| 3 | どの絵本を読んだか分からない | 未読の絵本に「未読」バッジ、「まだ読んでいない絵本が3冊」表示 |
| 4 | 本棚に同窓会の情報(開催日等)がない | 開催日・幹事メッセージを登録でき、「同窓会まであと12日」カウントダウンと「9人参加・6冊完成」進捗を表示 |
| 5 | 作成中の参加者が本棚から見えない | 「○○さんが作成中です」プレースホルダーカードを表示 |
| 6 | コメントのたびに名前を手入力 | 参加時の名前を記憶して自動入力 |
| 7 | 文字が小さい/参加の全体像が見えない | 閲覧画面に文字サイズ「小/中/大」切替、参加フォームに「①名前→②インタビュー→③スタイル選択→④完成」ステップ表示 |

## 画面・操作の流れ

1. 幹事が本棚作成時に開催日・メッセージを任意入力 → 本棚にカウントダウンと進捗バーが出る
2. 参加者が参加フォームでステップ表示を見て名前入力 → 名前がブラウザに記憶される
3. 本棚はグリッド表示。未読バッジ付きの絵本から読む → 読んだら既読になる
4. 絵本閲覧中は誰の絵本か常に見え、文字サイズを変えられる
5. コメント欄には自分の名前が自動で入っている

## できあがりの確認方法

| # | 確認項目 | 手順 | 期待される結果 |
|---|---------|------|--------------|
| 1 | 作者名表示 | /share/[uuid] を開く | ヘッダーに作者名と「N冊目/全M冊」 |
| 2 | グリッド | 本棚に4冊以上並べる | 折り返しグリッド+並び替えが効く |
| 3 | 未読管理 | 絵本を1冊読んで本棚に戻る | その絵本の未読バッジが消え未読数が減る |
| 4 | 同窓会文脈 | 開催日付きで本棚作成 | カウントダウン・メッセージ・進捗表示 |
| 5 | 作成中表示 | 参加だけして絵本未完成の状態 | 「○○さんが作成中」カード |
| 6 | 名前自動入力 | 参加後にコメント欄を開く | 名前が入力済み |
| 7 | 文字サイズ | 閲覧画面で「大」を選ぶ | 本文が大きくなり再訪時も維持 |

## 影響する画面

| 画面名 | URL | 影響内容 |
|--------|-----|---------|
| 共有閲覧 | /share/[uuid] | 作者ヘッダー・位置表示・文字サイズ切替 |
| 公開本棚 | /shelf/[shareUuid] | グリッド化・並び替え・未読・カウントダウン・進捗・作成中カード |
| 本棚作成 | /shelf/new | 開催日・メッセージ入力欄 |
| 参加 | /join/[joinToken] | ステップ表示・名前のローカル保存 |

---

# Part 2: 実装計画(AI用 — レビュー不要)

## 環境(Phase 0 検出結果)

- テスト: `npx vitest run` / Lint: `npm run lint`(`tsc --noEmit`) / PM: npm / E2E: なし(スキップ)
- 既存テスト: `src/__tests__/shelf-api.test.ts`, `shelf-page.test.ts`, `shelf-book-grid.test.ts`, `shelf-create-form.test.ts`, `shelf-join-form.test.tsx`, `share-engagement-panel.test.ts` ほか

## データ構造の変更

```diff
model Shelf {
  id             String      @id @default(cuid())
  name           String
+ eventDate      DateTime?
+ description    String?
  joinToken      String      @unique @default(uuid())
  ...
}
```

マイグレーション: `prisma/migrations/20260611100000_shelf_event_context/`(`ALTER TABLE "Shelf" ADD COLUMN "eventDate" TIMESTAMP(3), ADD COLUMN "description" TEXT;`)

## 機能要件 → 実装セット対応表

| ID | 要件 | 実装セット |
|----|------|-----------|
| FR-001 | 共有閲覧に作者名・位置表示 | 2(API)+ 5(UI) |
| FR-002 | 本棚グリッド+並び替え | 4(UI) |
| FR-003 | 未読/既読(localStorage) | 4(UI)+ 5(UI) |
| FR-004 | Shelf に開催日・メッセージ+カウントダウン+進捗 | 1(DB)+ 2(API)+ 3(server)+ 4(UI) |
| FR-005 | 作成中プレースホルダー | 3(server)+ 4(UI) |
| FR-006 | コメント名自動入力 | 6(UI) |
| FR-007 | 文字サイズ切替+参加ステップ表示 | 5(UI)+ 6(UI) |

## 実装セット

### 実装セット 1: DBスキーマ(Shelf.eventDate / description)

- prisma/schema.prisma(修正)、新規マイグレーションSQL
- テスト: `shelf-api.test.ts` に eventDate/description 付き作成のケースを追加(RED)→ セット2で GREEN

### 実装セット 2: API変更(TDD)

- `src/app/api/shelves/route.ts`: POST が `eventDate`(ISO日付, 任意)・`description`(任意, 最大長 500)を受理・保存・返却
- `src/app/api/shelves/[shelfId]/route.ts`: PATCH で eventDate/description 更新可
- `src/app/api/share/[uuid]/route.ts`: レスポンス `data.navigation` に `position: { current, total } | null` を追加(内部計算済みの index/total を公開するだけ)
- `src/types/index.ts`: `BookWithPages` に `authorName: string | null` 追加、`ShareNavigation` に `position` 追加
- テスト: shelf-api.test.ts(作成・更新・バリデーション)、share API の position(既存ナビテストを拡張)

### 実装セット 3: 本棚サーバーデータ(TDD)

- `src/app/shelf/[shareUuid]/page.tsx` のクエリ拡張:
  - shelf の eventDate/description 取得
  - 進捗: `interviews`(authorName 非null)数 と 完成本数
  - 作成中: shelfId 一致・authorName 非null で、公開済み完成本がまだ本棚にない Interview の authorName リスト
- テスト: `shelf-page.test.ts` を拡張(プレースホルダー・進捗の算出ロジックは純関数 `src/lib/shelfView.ts` に切り出してユニットテスト)

### 実装セット 4: 本棚UI(テストは既存分の維持+grid/sortユニット)

- `src/components/ShelfBookGrid.tsx`: "use client" 化、グリッド(grid-cols-2 sm:3 lg:4)、並び替え(新着順デフォルト/名前順)、未読バッジ(localStorage `ehon_read_books`)、未読数サマリ、作成中プレースホルダーカード
- `src/app/shelf/[shareUuid]/page.tsx`: カウントダウン(「同窓会まであとN日」/当日/終了後は非表示)、幹事メッセージ、進捗バー
- `src/components/ShelfCreateForm.tsx`: 開催日(date input)・メッセージ(textarea)の任意入力欄

### 実装セット 5: 共有閲覧UI

- `src/app/share/[uuid]/page.tsx`: 作者ヘッダー帯(アバター=名前1文字+「○○さんのおもいで」+「N冊目/全M冊」)、閲覧時に localStorage `ehon_read_books` へ bookId 記録
- `src/components/BookViewer.tsx`: 文字サイズ切替(小/中/大 → text-base/text-lg/text-xl、localStorage `ehon_reader_font_size`)。本文3箇所(BookViewer:327 / MobileBookPage:39 / PageTurnOverlay:46)に sizeClass を伝搬

### 実装セット 6: 参加・コメントUI

- `src/components/ShelfJoinForm.tsx`: ステップ表示(①〜④)、参加成功時に localStorage `ehon_display_name` 保存
- `src/components/ShareEngagementPanel.tsx`: displayName 初期値を `ehon_display_name` から復元、コメント投稿時にも保存

### 最終確認

- `npx vitest run` 全通過 / `npm run lint`(tsc)通過
- 失敗は3回まで自律修正、それでも駄目なら報告
