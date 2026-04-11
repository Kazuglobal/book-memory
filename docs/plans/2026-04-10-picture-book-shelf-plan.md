# 絵本らしい表紙・リアル見開き・共有本棚 実装計画

## Summary

同期会の参加者がそれぞれ自分の絵本を作成し、共有URLからお互いの作品を閲覧できる「本棚」機能を追加する。
あわせて表紙を専用絵本カバーUIとして再設計し、`BookViewer` を3D見開きページめくり体験に置き換える。
既存の絵本は再生成（課金）でやり直すことができ、全ページのビジュアルスタイルをプロンプト工夫により可能な範囲で改善する（Gemini はテキストプロンプトのみで seed 固定・参照画像渡しは不可のため、一貫性は保証ではなく目視確認ベースとする）。
認証は追加せず、公開URLを知っている人が閲覧できる方式を採用する。

## Status

### 2026-04-11 時点

- 実装済み:
  - Prisma スキーマ変更
  - shelf API / join API / public shelf API
  - interview shelf 参加対応
  - regenerate checkout / webhook / payment processing
  - Gemini style anchor
  - 画像生成完了時の shelf 自動追加
  - regenerate 成功時の旧版から新版への棚差し替え
  - `/shelf/new` / `/join/[joinToken]` / `/shelf/[shareUuid]`
  - `/library` 棚表示
  - `BookViewer` 見開き化と表紙 UI
- 自動検証済み:
  - `npx tsc --noEmit`
  - `npm run build`
  - shelf / regenerate / prompt / viewer 関連の Vitest
- 手動ブラウザ QA 済み:
  - Scenario 1: home からの初回購入フロー完走
  - Scenario 2: shelf 作成 -> join -> 決済 -> 生成 -> public shelf 反映
  - Scenario 3: regenerate 決済 -> success -> generate -> 新版本表示
  - Scenario 4: failure injection -> refunded 表示 -> 旧版維持
  - Scenario 5: desktop 見開き / mobile 単ページ fallback
  - Scenario 6: 旧 share URL の継続表示と invalid UUID reject
- 未実施:
  - なし（2026-04-11 時点の想定シナリオは一巡済み）

---

## ユースケース

```
1. 幹事が /shelf/new で「本棚名」を入力し本棚を作成
      ↓
2. 幹事が参加者に 2 種類の URL を配布
   ・参加 URL (/join/[joinToken])   → これを踏んで絵本を作ると本棚に自動追加
   ・閲覧 URL (/shelf/[shareUuid])  → 完成した全員の絵本を見るだけ

3. 参加者: 参加URL → 名前入力 → インタビュー → 決済 → 絵本生成 → 本棚に自動追加
4. 全員が閲覧URLから完成絵本を一覧・閲覧できる
5. 気に入らなければ再生成(有料) → 旧版を非表示にして新版を本棚に反映
```

---

## Implementation Changes

### データモデル

**追加テーブル**

```prisma
model Shelf {
  id         String        @id @default(cuid())
  name       String                               // 「〇〇年卒 同期会」など
  joinToken  String        @unique @default(uuid()) // 参加URL用トークン
  shareUuid  String        @unique @default(uuid()) // 閲覧URL用UUID
  createdAt  DateTime      @default(now())
  interviews Interview[]
  books      ShelfBook[]
}

model ShelfBook {
  id        String   @id @default(cuid())
  shelfId   String
  bookId    String
  createdAt DateTime @default(now())
  shelf     Shelf    @relation(fields: [shelfId], references: [id])
  book      Book     @relation(fields: [bookId], references: [id], onDelete: Cascade)
  @@unique([shelfId, bookId])
  @@index([shelfId])
}
```

**既存テーブル変更**

| テーブル | 変更内容 |
|--------|--------|
| `Interview` | `shelfId String?`（参加本棚） / `shelf Shelf? @relation(fields: [shelfId], references: [id])` / `authorName String?`（参加URL経由時に入力） / `book Book?` → `books Book[]`（再生成で複数冊対応） |
| `Book` | `interviewId` の `@unique` 削除（再生成で同一interview → 複数Book） / `authorName String?` 追加 / `isLatest Boolean @default(true)` 追加 / `shelfBooks ShelfBook[]` 追加 / SQLite の手書き migration で `WHERE isLatest = 1` の部分ユニークインデックスを追加 |
| `Payment` | `type String @default("initial")` 追加（`"initial"` \| `"regenerate"`） / `sourceBookId String?` 追加（再生成元 Book の追跡と重複防止用） |

**`Interview.book` → `Interview.books[]` 変更の影響範囲**

- `prisma.book.findUnique({ where: { interviewId } })` は使えなくなるため、`findFirst({ where: { interviewId, isLatest: true } })` に置換する
- 少なくとも既存の [style-select/[interviewId]/page.tsx](C:\Users\s1598\storybook-app\omoide-ehon\src\app\style-select\[interviewId]\page.tsx) は `isLatest=true` の最新本だけを見る形へ修正する
- 今後 `Interview` を `include: { books: true }` で読む箇所は `interview.books.find((b) => b.isLatest)` を最新本の取得パターンとして統一する
- `Payment.bookId` による決済済み本の参照導線は維持し、成功ページや verify API は引き続き `bookId` 優先で遷移する

**authorName の保存経路**

`Interview.authorName`（参加URL経由時にフロントから送信）→ `processPaymentAndGenerateBook` で Book 作成時にコピー。

```
/join/[joinToken] で名前入力
    ↓
POST /api/interviews  { shelfToken, authorName }
    ↓  ← Interview.authorName に保存
processPaymentAndGenerateBook
    ↓  ← interview.authorName を Book.authorName にコピーして Book 作成
```

初回生成時は `Interview.authorName` を `Book.authorName` にコピーする。
再生成時は `sourceBookId` で取得した旧 `Book.authorName` を新 Book に引き継ぐ。
`sourceBookId` に紐づく旧 Book が見つからない場合は regenerate を続行せず、Payment を失敗扱いにして早期終了する。

**本棚への自動追加タイミング**

> `processPaymentAndGenerateBook` は Book を `status="generating"` で作成し、画像生成完了後の最終化処理まで責務を持つ。
> `geminiImage.ts` は「画像生成結果と最終 status の確定」までに留め、Shelf / isLatest の更新は `processPayment.ts` 側
> （必要なら専用 helper を同ファイル近傍に抽出）で行う。

```
processPaymentAndGenerateBook
    ↓ generateBookImages(bookId, pages) を await
    ↓ 戻り値の最終 status が "completed" または "partial" のときだけ finalizeBookForShelf() を実行
    ↓ Interview.shelfId が存在する場合のみ ShelfBook を upsert / 差し替え
```

- `completed` / `partial` の両方を本棚に追加する
  （`partial` は画像一部失敗の有料本であり、現行 UI でも閲覧可能扱いのため除外しない）
- 再生成時は新 Book が `completed` / `partial` になるまで旧版を維持し、成功確定後にだけ
  `旧 Book.isLatest = false` → `旧 ShelfBook` 削除 → `新 ShelfBook` 追加を行う
- 新 Book が `failed` の場合は旧版をそのまま残し、本棚表示を切り替えない
- 再生成成功時の `旧 Book.isLatest = false` / `旧 ShelfBook` 削除 / `新 ShelfBook` 追加は
  必ず `prisma.$transaction()` で 1 トランザクションにまとめる

---

### UI / UX

| 画面 | 変更内容 |
|-----|--------|
| `/shelf/new` | 本棚名入力フォーム → 作成完了後に参加URL・閲覧URLを表示 |
| `/join/[joinToken]` | 本棚名確認 + 作者名入力 → Interview開始（shelfId付き） |
| `/shelf/[shareUuid]` | 完成した全員の絵本カード（作者名・タイトル・表紙）一覧。`authorName = null` は「匿名」と表示する。各カードから絵本を開く |
| `/library` | カード一覧から木製本棚レイアウトに変更。`isLatest=false` の旧版は非表示 |
| `/book/[bookId]` | `isLatest=true` かつ `completed` / `partial` のときだけ「気に入らない？再生成する」ボタンを追加 |
| `BookViewer` | 単ページ切替から3D見開きへ変更（綴じ・紙の厚み・影・裏面透け感・左右めくり） |
| 表紙 | 専用レイアウト（紙/布テクスチャ風背景・タイトル帯・装飾枠・先頭画像をメインアートに使用） |

**モバイル対応**
- 見開きはブレークポイント（`< 640px`）で単ページ表示にフォールバック
- 操作ボタンはタップ可能サイズに最適化

---

### API / Routing

**追加ルート**

| Method | Path | 目的 |
|--------|------|-----|
| POST | `/api/shelves` | 本棚作成（`name` を受け取り `joinToken`・`shareUuid` を返す） |
| GET | `/api/shelves/join/[joinToken]` | 参加トークン検証（本棚名を返す） |
| GET | `/api/share/shelf/[uuid]` | 公開本棚データ取得（`isLatest=true` かつ `completed` / `partial` の本のみ） |

**変更ルート**

| Method | Path | 変更内容 |
|--------|------|--------|
| POST | `/api/interviews` | `shelfToken?` / `authorName?` を受け取り、`shelfId`・`authorName` を Interview に保存 |
| POST | `/api/checkout` | `type: "regenerate"` + `bookId` を追加サポート。初回は `interviewId` 単位、再生成は `sourceBookId` 単位で `pending` 決済を 1 件までに制限 |
| POST | `/api/webhooks/stripe` | `metadata.type` を参照し初回/再生成で必須メタデータのガード節を分岐。初回は `interviewId` 必須、再生成は `bookId` 必須に切り替える |
| GET | `/api/share/[uuid]` | 既存個別共有を維持。`uuid` 形式バリデーションを追加し、`/api/share/shelf/[uuid]` と責務を明確化 |

**再生成 checkout の戻り先設計**

現行 checkout は `cancel_url` を常に `/plan-select/[interviewId]` に向けているが、再生成起点は `/book/[bookId]` のため別途設計が必要。

```
type="initial"（現行）:
  success_url → /checkout/success?session_id={CHECKOUT_SESSION_ID}
  cancel_url  → /plan-select/[interviewId]?style=[style]

type="regenerate"（追加）:
  success_url → /checkout/success?session_id={CHECKOUT_SESSION_ID}&regen=true
  cancel_url  → /book/[bookId]    ← キャンセルで元の絵本に戻る
```

Stripe セッション作成時に `metadata.bookId`・`metadata.type` を追加し、Payment にも `sourceBookId = bookId` を保存して webhook 側で分岐する。
`/checkout/success` は `regen=true` を検知してメッセージを変える（「再生成中です」）。
初回生成・再生成とも verify 完了後の遷移先は `/generate/[bookId]` に統一し、`status="generating"` の新 Book を直接 `/book/[bookId]` で開かない。
`shelfId` は `Interview` に保存済みのため、checkout 以降は追加パラメータで持ち回さず DB 参照で引き継ぐ。

**ルーティング / バリデーション注意点**

- `/api/share/[uuid]` と `/api/share/shelf/[uuid]` は App Router 上で静的セグメント `/api/share/shelf/*` が優先される想定。ただし既存個別共有 route 側にも UUID 形式チェックを入れ、無効文字列を早期 reject する
- `/shelf/new` と `/shelf/[shareUuid]` は App Router では静的ルート `/shelf/new` が優先されるため共存可能。`shareUuid = "new"` は静的ルートが優先される前提で問題ない
- `joinToken` は UUID、`bookId` / `interviewId` は既存の `isValidId()`（cuid）で検証する
- UUID 系の検証は既存 `isValidId()` を流用せず、新規 `isValidUuid()` を `src/lib/validation.ts` に追加して分離する
- `/checkout/success` は `regen=true` の表示分岐だけでなく、既存の `session_id -> payment -> bookId` 解決ロジックを再生成時にも維持する

**processPaymentAndGenerateBook の変更**

```
再生成時（metadata.type = "regenerate"）:
  1. 旧 Book（metadata.bookId）を取得し authorName を引き継いで新 Book を generating で作成
  2. Payment.sourceBookId により同一旧本への重複 regenerate pending を防止
  3. generateBookImages 完了後、新 Book が completed / partial の場合のみ
     旧 Book を isLatest = false に更新し、旧 ShelfBook を削除して新 ShelfBook に差し替える
  4. 新 Book が failed の場合は旧 Book / 旧 ShelfBook を維持する
```

---

### デザイン一貫性（画像生成）

> **制約**: `geminiImage.ts` はテキストプロンプトを投げるだけで参照画像渡し・seed 固定は不可。
> 完全な一貫性は保証できないため、プロンプト工夫による「改善」として扱い、受け入れ基準は目視確認とする。

`geminiImage.ts` を 2 段階生成に変更し、一貫性を高める：

**Phase 1 — ページ 0 を先行生成（シリアル）**
通常プロンプト + スタイル統一指示を付加して生成する。他ページより先に完了させる。

**Phase 2 — ページ 1 以降を生成**
各プロンプトに以下を注入し、ページ 0 のプロンプト文字列を「スタイルアンカー」として参照させる：

```
[Style reference – established in page 0]
{page0ImagePrompt}

Keep consistent across all pages: character appearance (face, clothing, proportions),
color palette, brushstroke texture, lighting direction, and line weight.
This is page {X} of {Y}.
```

**プロンプト構造変更**
- `generateBookContent`（`geminiText.ts`）が返す `imagePrompt` にスタイル修飾子を含めるよう統一
- `generateBookImages(bookId, pages)` の公開シグネチャは維持し、関数内部で「ページ 0 先行生成 → そのプロンプトを残ページへ注入」の制御を行う
- ページ 0 のプロンプト文字列を関数内で引き回す（DB 保存は不要）
- 単体テストでは「ページ 0 のプロンプト文字列がページ 1 以降の最終プロンプトに注入されること」を自動確認する

---

## Public APIs / Types

追加・変更する主要インターフェース：

```typescript
// 追加
type Shelf = { id: string; name: string; joinToken: string; shareUuid: string; createdAt: string }
type ShelfBook = { id: string; shelfId: string; bookId: string; createdAt: string }
type ShelfWithBooks = Shelf & { books: BookSummary[] }  // 公開本棚レスポンス用

// 変更
type BookSummary = {
  id: string
  title: string
  authorName: string | null   // 追加
  isLatest: boolean            // 追加
  illustrationStyle: string
  status: string
  createdAt: string
  coverImagePath: string | null
}

// Checkout リクエスト
type CheckoutRequest = {
  interviewId?: string               // initial 時は必須、regenerate 時は不要
  illustrationStyle: string
  plan: string
  email: string
  type?: "initial" | "regenerate"  // 追加
  bookId?: string                  // regenerate 時に必須
}
```

**CheckoutRequest 検証ルール**

- `type !== "regenerate"` の初回 checkout では `interviewId` 必須、`bookId` 不要
- `type === "regenerate"` では `bookId` 必須、`interviewId` は body から受け取らず DB 上の元 Book から解決する
- `Payment.interviewId` は nullable にせず、再生成時も `sourceBook.interviewId` を DB から引いて必ず保存する
- `Payment.bookId` は「この決済で新しく生成された Book の ID」を指し続ける
- `Payment.sourceBookId` は再生成元の旧 Book の ID を指し、重複 regenerate pending の防止にだけ使う
- `Book.isLatest` の単一性は checkout の pending ブロックだけに依存せず、DB の部分ユニークインデックスと transaction 内 guard の二段で守る

---

## 実装フェーズ

| Phase | 内容 | 依存 |
|-------|-----|-----|
| 1 | Prisma スキーマ変更（Shelf / ShelfBook 追加、Book / Interview / Payment 変更） | なし |
| 2 | 本棚 API 追加（POST /api/shelves、GET /api/shelves/join/[joinToken]、GET /api/share/shelf/[uuid]） | Phase 1 |
| 3 | Interview API 変更（shelfToken 対応）/ checkout API 変更（再生成対応）/ `/checkout/success` の regen 分岐整理 / processPaymentAndGenerateBook 変更 | Phase 1 |
| 4 | geminiImage.ts 2段階生成（デザイン一貫性） | Phase 1 |
| 5 | 表紙 UI 変更・BookViewer 見開き化・`/book/[bookId]` の再生成ボタン追加 | Phase 3 |
| 6 | 本棚ページ追加（/shelf/new、/join/[joinToken]、/shelf/[shareUuid]）/ library リニューアル | Phase 2・3 |

---

## Test Plan

**Prisma / API**
- Shelf 作成後、joinToken・shareUuid が一意で生成されること
- `/join/[joinToken]` で正しい本棚名が返ること、無効トークンは 404
- `completed` / `partial` の本が `/api/share/shelf/[uuid]` で取得できること
- `generating` / `failed` の本は本棚に追加されないこと
- 再生成成功後、旧 Book の `isLatest=false` が確認でき、本棚が新版に差し替わること
- 再生成失敗時、旧 Book / 旧 ShelfBook が維持され、本棚から作品が消えないこと
- 再生成成功時の `isLatest` 切替と `ShelfBook` 差し替えが `prisma.$transaction()` 内で一括実行されること
- `interviewId` ごとの `isLatest=true` が DB 制約で 1 冊に保たれること
- `type="initial"` の重複支払いはブロックされること
- `type="regenerate"` は同一 `interviewId` でも通過できること
- `type="regenerate"` は同一 `sourceBookId` に対する pending 決済がある場合はブロックされること
- `Payment.bookId` が常に「新しく生成された Book」の ID を指し、`Payment.sourceBookId` が再生成元旧 Book を指すこと
- `/api/share/[uuid]` が無効 UUID 文字列を 404/400 として弾き、`/api/share/shelf/[uuid]` と衝突しないこと
- `style-select/[interviewId]` が `findFirst({ interviewId, isLatest: true })` ベースで最新本を解決できること
- `/checkout/success?regen=true` でも verify 完了後は `/generate/[bookId]` に遷移し、生成中の新 Book を直接 `/book/[bookId]` で開かないこと

**UI**
- `/shelf/new` で本棚が作成でき、参加URL・閲覧URLが表示されること
- `/join/[joinToken]` で名前入力後にインタビューが開始できること
- 公開本棚に完成本（作者名付き）が表示されること
- `BookViewer` 見開きでページ番号・左右遷移・最初/最後ページ制御が正しいこと
- モバイル幅（< 640px）で単ページ表示にフォールバックすること

**デザイン一貫性**
- 生成された複数ページのイラストのスタイル（色調・キャラクター造形）が改善されていること（目視確認。完全一貫性は保証しない）
- ページ 0 のプロンプト文字列がページ 1 以降の生成プロンプトへ注入されること（ユニットテスト）

**回帰**
- 既存の個別本共有 URL `/share/[uuid]` が引き続き読めること
- 生成中の本は `/generate/[bookId]` 導線を維持すること
- 既存の `BookSummary` / `BookWithPages` 依存箇所が壊れないこと
- `isLatest=true` の本のみ `/library` に表示されること

---

## Assumptions

- 本棚作成は URL を知っている人なら誰でも行える（認証なし）
- 本計画ではレートリミットは入れないが、将来課題 `Future-1: /shelf/new` と `/api/shelves` へのレートリミット追加を別 Issue 化する
- `authorName` は初回生成では `Interview` から `Book` にコピーし、再生成では旧 `Book.authorName` を引き継ぐ。参加URL経由でない直接利用時は名前入力不要（`authorName = null`）
- 公開本棚やライブラリで `authorName = null` を表示する場合は「匿名」で統一する
- 閲覧 URL は有効期限なし（`ShareLink` と別管理）
- 再生成の料金は初回と同じ light / standard / premium プランを使用
- 旧版（`isLatest=false`）はライブラリ・本棚の通常表示から非表示（完全削除はしない）
- 旧版に発行済みの個別共有 URL（`/share/[uuid]`）は旧版を指し続けて構わない（有効期限切れまで旧版が読める）
- 旧版 Book は保持し続けるため、DB 増加に対するアーカイブ/削除戦略は将来課題とする
- `isLatest=true` の単一性は SQLite の部分ユニークインデックス `Book(interviewId) WHERE isLatest = 1` で保証する。加えて差し替え transaction 内でも既存 latest の有無を確認し、制約違反時は regenerate を失敗扱いにして旧版を維持する
- 表紙画像の追加生成は今回必須にせず、既存の先頭ページ画像を表紙専用レイアウトに載せる
- 見開きアニメーションは CSS ベースの 3D 表現で実装（専用ライブラリなし）
- モバイルでは見開きを単ページ表示にフォールバックする
- 画像生成の一貫性はプロンプト工夫による改善のみ。seed 固定・参照画像渡しは Gemini API で不可のため保証はしない

---

## 詳細タスク分解

以下は、上記フェーズをそのまま実装に移せるように、作業単位をさらに細かくした一覧。
順序は「DB/契約 → API/決済 → 非同期生成 → 画面 → 回帰確認」の依存に合わせている。

### Phase 1: Prisma・型・共通バリデーションの土台

#### Task 1-1: Prisma スキーマに本棚・再生成用のモデル変更を入れる

**Files**
- Modify: `omoide-ehon/prisma/schema.prisma`

**Steps**
1. `Shelf` と `ShelfBook` を追加し、`joinToken` / `shareUuid` / relation を定義する
2. `Interview` に `shelfId` / `authorName` / `books` relation を追加する
3. `Book` から `interviewId @unique` を外し、`authorName` / `isLatest` / `shelfBooks` を追加する
4. `Payment` に `type` / `sourceBookId` を追加し、再生成時も `interviewId` を必須で持つ前提を維持する
5. `onDelete` と nullable の整合を見直し、`ShelfBook.book` だけが cascade で落ちる形に揃える
6. `Book(interviewId) WHERE isLatest = 1` の部分ユニークインデックスを migration 前提で設計に含める

**Done When**
- Prisma schema 上で本棚参加・複数冊・再生成の関係が表現できる

#### Task 1-2: Prisma migration を作成して既存データ影響を確認する

**Files**
- Modify: `omoide-ehon/prisma/migrations/*/migration.sql`
- Verify: `omoide-ehon/prisma/schema.prisma`

**Steps**
1. `CLAUDE.md` の通常運用は `db push` でも、この変更は部分ユニークインデックスが必要なため migration を正とする方針を明記する
2. 新 migration を生成する
3. `Book.interviewId` の unique 制約除去 SQL を確認する
4. `Shelf` / `ShelfBook` 作成 SQL を確認する
5. SQLite 向けに `CREATE UNIQUE INDEX ... ON Book(interviewId) WHERE isLatest = 1` を手書きで追加する
6. `Payment` の列追加で既存 row に default が入ることを確認する
7. rollback が難しい箇所をメモする

**Done When**
- migration SQL を見れば DB 変更内容と `db push` では足りない理由が説明できる

#### Task 1-3: Prisma Client と共有型を新契約に合わせる

**Files**
- Modify: `omoide-ehon/src/types/index.ts`
- Modify: `omoide-ehon/src/lib/constants.ts`
- Modify: `omoide-ehon/src/lib/checkout.ts`

**Steps**
1. `BookSummary` に `authorName` / `isLatest` を追加する
2. `Shelf` / `ShelfBook` / `ShelfWithBooks` 用の型を追加する
3. checkout request 型の前提を `initial` / `regenerate` 両対応に合わせる
4. `BookStatus` の扱いが `partial` を含めて UI 側と一致しているか確認する

**Done When**
- 型だけ見て API と UI の受け渡しが分かる

#### Task 1-4: UUID と cuid の検証を分離する

**Files**
- Modify: `omoide-ehon/src/lib/validation.ts`
- Modify: `omoide-ehon/src/__tests__/validation.test.ts`

**Steps**
1. 既存 `isValidId()` が cuid 専用であることを明確にする
2. `isValidUuid()` を追加する
3. `"shelf"` や `"new"` のような文字列を UUID として通さないテストを追加する
4. 個別共有 UUID と本棚共有 UUID の両方で使い回せる形にする

**Done When**
- route 側で UUID/cuid の使い分けを迷わない

### Phase 2: 既存導線を壊さずに本棚・再生成の API 契約を追加する

#### Task 2-1: Interview 作成 API を shelf 参加対応に拡張する

**Files**
- Modify: `omoide-ehon/src/app/api/interviews/route.ts`
- Modify: `omoide-ehon/src/lib/schemas.ts`
- Modify: `omoide-ehon/src/__tests__/interview-flow.test.ts`

**Steps**
1. request body で `shelfToken?` / `authorName?` を受け取れるようにする
2. `shelfToken` があるときだけ `Shelf` を解決し、`Interview.shelfId` に保存する
3. `authorName` は空文字を弾き、未参加導線では `null` を許容する
4. 既存の「名前なしで通常インタビュー開始」導線が壊れていないことを確認する

**Done When**
- 通常作成と参加 URL 経由作成の両方を 1 route で扱える

#### Task 2-2: 本棚作成 API を追加する

**Files**
- Create: `omoide-ehon/src/app/api/shelves/route.ts`
- Modify: `omoide-ehon/src/lib/validation.ts`

**Steps**
1. `name` を受けて `Shelf` を作成する POST route を追加する
2. response に `joinToken` / `shareUuid` / 表示用 URL を返す形を決める
3. 本棚名の最小文字数・空白-only の扱いを決める
4. 認証なし前提なので、入力バリデーションを厳しめにする

**Done When**
- フロントがこの response だけで「参加 URL / 閲覧 URL 表示」に進める

#### Task 2-3: joinToken 検証 API を追加する

**Files**
- Create: `omoide-ehon/src/app/api/shelves/join/[joinToken]/route.ts`
- Modify: `omoide-ehon/src/lib/validation.ts`

**Steps**
1. `joinToken` を UUID として検証する
2. 対応する `Shelf` を取得し、本棚名だけ返す
3. 無効 token と未登録 token を 404 で返す
4. UI が表示に使う最小データだけ返す

**Done When**
- `/join/[joinToken]` ページが事前フェッチだけで参加可否を判断できる

#### Task 2-4: 公開本棚 API を追加する

**Files**
- Create: `omoide-ehon/src/app/api/share/shelf/[uuid]/route.ts`
- Modify: `omoide-ehon/src/types/index.ts`

**Steps**
1. `shareUuid` を UUID として検証する
2. `isLatest=true` かつ `status in ("completed", "partial")` の本だけ返す query を組む
3. 各本に `authorName` / `title` / 表紙画像 / `bookId` を含める
4. 本が 0 冊でも本棚自体は返し、空 state を描けるようにする

**Done When**
- 本棚閲覧画面がこの API だけで描画できる

#### Task 2-5: 既存個別共有 API に UUID バリデーションを入れる

**Files**
- Modify: `omoide-ehon/src/app/api/share/[uuid]/route.ts`
- Modify: `omoide-ehon/src/__tests__/validation.test.ts`

**Steps**
1. `params.uuid` を `isValidUuid()` で検証する
2. 無効文字列なら DB に触る前に 400/404 を返す
3. `/api/share/shelf/[uuid]` との責務差分をコメントで明確にする
4. 既存の期限切れ・非公開・未存在の分岐が壊れていないか確認する

**Done When**
- `"shelf"` を個別共有 route が誤って処理しない

### Phase 3: checkout・webhook・決済後生成を再生成対応にする

#### Task 3-1: checkout request の純粋関数バリデーションを分岐対応にする

**Files**
- Modify: `omoide-ehon/src/lib/checkout.ts`
- Modify: `omoide-ehon/src/__tests__/checkout.test.ts`

**Steps**
1. `type?: "initial" | "regenerate"` を受け取れるようにする
2. `initial` では `interviewId` 必須・`bookId` 不要にする
3. `regenerate` では `bookId` 必須・`interviewId` を body から受け取らない形にする
4. `getCheckoutRedirectTarget` と success status 判定への影響を確認する

**Done When**
- route 実装前に request 契約をユニットテストで固定できている

#### Task 3-2: checkout API を initial / regenerate の 2 系統に分岐する

**Files**
- Modify: `omoide-ehon/src/app/api/checkout/route.ts`
- Modify: `omoide-ehon/src/lib/stripe.ts`
- Modify: `omoide-ehon/src/__tests__/checkout-route-regressions.test.ts`

**Steps**
1. `initial` は現行通り interview 完了チェックを通す
2. `regenerate` は元 `Book` を取得し、そこから `interviewId` を解決する
3. `initial` は `interviewId` 単位、`regenerate` は `sourceBookId` 単位で pending をブロックする
4. Stripe metadata に `type` / `bookId` を追加する
5. `cancel_url` を `type` ごとに `/plan-select/[interviewId]` と `/book/[bookId]` で切り替える
6. Payment 作成時に `sourceBookId` と `type` を保存する

**Done When**
- 初回購入と再生成購入が同じ route で扱え、重複決済ブロック条件が明確になっている

#### Task 3-3: Stripe webhook のメタデータ分岐を追加する

**Files**
- Modify: `omoide-ehon/src/app/api/webhooks/stripe/route.ts`
- Modify: `omoide-ehon/src/__tests__/checkout-route-regressions.test.ts`
- Reference: `omoide-ehon/scripts/test-webhook.ts`

**Steps**
1. `metadata.type` がない既存 session は `initial` とみなす方針を決める
2. `initial` は `interviewId` 必須、`regenerate` は `bookId` 必須でガードする
3. `processPaymentAndGenerateBook` に必要な引数を type ごとに組み立てる
4. webhook 再送時も idempotent に処理できることを確認する

**Done When**
- Stripe metadata の不整合で誤生成しない

#### Task 3-4: 決済成功ページを regenerate メッセージに対応させる

**Files**
- Modify: `omoide-ehon/src/app/checkout/success/page.tsx`
- Modify: `omoide-ehon/src/lib/checkout.ts`

**Steps**
1. `regen=true` の query parameter を読み取る
2. 文言だけを分岐し、verify 後の遷移は従来通り `/generate/[bookId]` に統一する
3. 「生成中の新 Book を直接 `/book/[bookId]` で開かない」前提が崩れていないか確認する

**Done When**
- 初回と再生成でユーザー向けメッセージだけが変わり、ロジックは分岐しすぎていない

#### Task 3-5: processPaymentAndGenerateBook を複数冊・再生成対応に書き換える

**Files**
- Modify: `omoide-ehon/src/lib/processPayment.ts`
- Modify: `omoide-ehon/src/lib/geminiText.ts`

**Steps**
1. 既存 `Payment.status = pending -> paid` の idempotency guard は維持する
2. `initial` では `Interview.authorName` を新 `Book.authorName` にコピーする
3. `regenerate` では元 `Book` を読み、`authorName` と `interviewId` を引き継いで新 Book を作る
4. 元 `Book` が存在しない場合は regenerate を続行せず、明示エラーで止める
5. `Interview.book` 前提の参照箇所を `latest book` 解決パターンに置き換える
6. 失敗時 refund の流れが type 追加で壊れないことを確認する

**Done When**
- 1 interview に複数の `Book` を作成でき、存在しない旧 Book を起点に再生成しない

### Phase 4: 非同期画像生成と本棚反映を安全に切り替える

#### Task 4-1: page 0 先行生成のプロンプト制御を入れる

**Files**
- Modify: `omoide-ehon/src/lib/geminiImage.ts`
- Modify: `omoide-ehon/src/__tests__/prompts.test.ts`

**Steps**
1. page 0 を先に 1 枚だけ生成する流れへ変更する
2. page 0 の `imagePrompt` を style anchor として保持する
3. page 1 以降の最終 prompt に style anchor 文言を注入する
4. `generateBookImages(bookId, pages)` の公開シグネチャは変えない

**Done When**
- prompt 文字列だけ見て「page 0 が参照されている」と確認できる

#### Task 4-2: 画像生成結果に応じた `Book.status` 更新を返し、shelf 反映は processPayment 側で行う

**Files**
- Modify: `omoide-ehon/src/lib/geminiImage.ts`
- Modify: `omoide-ehon/src/lib/processPayment.ts`

**Steps**
1. 画像生成の各 page 更新処理は維持しつつ、最後に `Book.status` を `completed` / `partial` / `failed` に確定する
2. `geminiImage.ts` は Shelf を参照せず、最終 status を `processPaymentAndGenerateBook` に返す
3. `processPayment.ts` 側で `Interview.shelfId` を参照し、対象があるときだけ `ShelfBook` 反映処理へ進む
4. `initial` は `ShelfBook.upsert` で追加する
5. `regenerate` は新 Book 成功時だけ旧 Book を `isLatest=false` にし、旧 `ShelfBook` を外して新 `ShelfBook` を付ける
6. `failed` 時は旧版を一切触らない

**Done When**
- `geminiImage.ts` が画像生成責務だけに留まり、本棚差し替えタイミングが「新 Book 成功後のみ」で固定される

#### Task 4-3: 再生成差し替えを transaction にまとめる

**Files**
- Modify: `omoide-ehon/src/lib/geminiImage.ts`

**Steps**
1. 旧 `Book.isLatest=false`
2. 旧 `ShelfBook` 削除
3. 新 `ShelfBook` 追加
4. transaction 冒頭で既存 `isLatest=true` の競合有無を確認し、想定外なら中断する
5. 必要なら新 `Book.isLatest=true` 明示
6. 上記を 1 つの `prisma.$transaction()` にまとめる

**Done When**
- 差し替え途中で棚から本が消える中間状態が発生せず、`isLatest=true` が 2 冊同時に成立しない

### Phase 5: 既存画面のデータ取得と最新本参照を更新する

#### Task 5-1: `Interview.book` 前提の既存ページを `latest book` 参照に置き換える

**Files**
- Modify: `omoide-ehon/src/app/style-select/[interviewId]/page.tsx`
- Modify: `omoide-ehon/src/app/plan-select/[interviewId]/page.tsx`
- Modify: `omoide-ehon/src/app/generate/[bookId]/page.tsx`
- Modify: `omoide-ehon/src/app/api/books/route.ts`
- Modify: `omoide-ehon/src/app/api/books/[bookId]/route.ts`

**Steps**
1. `findUnique({ where: { interviewId } })` のような unique 前提取得を洗い出す
2. `findFirst({ where: { interviewId, isLatest: true } })` へ置換する
3. `include: { books: true }` の箇所では `createdAt DESC` の最新本解決ルールを揃える
4. `isLatest=false` を通常 UI で拾わないことを確認する

**Done When**
- 再生成後も既存導線が必ず最新版へ着地する

#### Task 5-2: `/library` を latest only の本棚表示へ置き換える

**Files**
- Modify: `omoide-ehon/src/app/library/page.tsx`
- Modify: `omoide-ehon/src/components/BookCard.tsx`
- Modify: `omoide-ehon/src/app/globals.css`

**Steps**
1. `isLatest=true` の本だけ取得する
2. 旧版を件数表示に含めない
3. グリッドから木製本棚レイアウトへ変える場合の component 責務を分ける
4. 空 state と 1 冊以上の state で視覚差を明確にする

**Done When**
- ライブラリで旧版が混ざらない

#### Task 5-3: `/book/[bookId]` に再生成 CTA を追加する

**Files**
- Modify: `omoide-ehon/src/app/book/[bookId]/page.tsx`
- Modify: `omoide-ehon/src/components/BookViewer.tsx`
- Modify: `omoide-ehon/src/components/PlanSelector.tsx`

**Steps**
1. `book.status === generating` の redirect は維持する
2. `isLatest=true` かつ completed / partial の本だけ「再生成する」導線を表示する
3. CTA から checkout request `type=regenerate` / `bookId` を送る導線を作る
4. 旧版共有導線と競合しない配置にする

**Done When**
- 旧版ページには CTA が出ず、最新版の閲覧ページからだけ安全に再生成に入れる

### Phase 6: 新規ページ追加と閲覧体験のリニューアル

#### Task 6-1: `/shelf/new` を追加する

**Files**
- Create: `omoide-ehon/src/app/shelf/new/page.tsx`
- Create: `omoide-ehon/src/components/ShelfCreateForm.tsx`

**Steps**
1. 本棚名入力フォームを作る
2. POST `/api/shelves` を叩く client action を作る
3. 作成後に参加 URL / 閲覧 URL を表示する
4. コピーしやすい UI とエラー表示を用意する

**Done When**
- 幹事が 1 画面で URL 発行まで完了できる

#### Task 6-2: `/join/[joinToken]` を追加する

**Files**
- Create: `omoide-ehon/src/app/join/[joinToken]/page.tsx`
- Create: `omoide-ehon/src/components/ShelfJoinForm.tsx`

**Steps**
1. joinToken を使って本棚名を表示する
2. 作者名入力フォームを置く
3. 送信時に `/api/interviews` へ `shelfToken` / `authorName` を渡す
4. interview 開始後の遷移先を既存導線に接続する

**Done When**
- 参加 URL 経由で shelf 付き interview を開始できる

#### Task 6-3: `/shelf/[shareUuid]` を追加する

**Files**
- Create: `omoide-ehon/src/app/shelf/[shareUuid]/page.tsx`
- Create: `omoide-ehon/src/components/ShelfBookGrid.tsx`

**Steps**
1. 公開本棚 API を呼んで本棚名と一覧を表示する
2. 本ごとに作者名・タイトル・表紙画像を見せ、`authorName = null` は「匿名」で描画する
3. 各カードから `/book/[bookId]` へ遷移できるようにする
4. 0 冊時の空 state と、読込失敗時の state を分ける

**Done When**
- 閲覧 URL だけで完成本一覧を見られ、無名利用者の表示が未定義にならない

#### Task 6-4: `BookViewer` を見開き UI に作り替える

**Files**
- Modify: `omoide-ehon/src/components/BookViewer.tsx`
- Modify: `omoide-ehon/src/app/globals.css`
- Reference: `omoide-ehon/src/components/NarrationPlayer.tsx`

**Steps**
1. cover / left page / right page の状態管理を定義する
2. desktop は見開き、mobile は単ページにフォールバックする
3. 3D 回転・影・綴じ目・裏写り表現を CSS で追加する
4. ページ番号、左右遷移、スワイプ操作、最終ページ制御を壊さない
5. narration がどのページに紐づくかを整理する

**Done When**
- 表紙から本文まで、操作感が単ページ切替から「本をめくる」体験に変わり、narration の紐付け先が左右ページのどちらかで明示されている

#### Task 6-5: 表紙レイアウトを専用デザインにする

**Files**
- Modify: `omoide-ehon/src/components/BookViewer.tsx`
- Modify: `omoide-ehon/src/app/globals.css`

**Steps**
1. 先頭画像をメインアートとして使う cover レイアウトを作る
2. タイトル帯、装飾枠、紙/布の質感を CSS で定義する
3. 画像がない場合の代替 cover 表現を用意する
4. 既存ブランドカラーとの整合を確認する

**Done When**
- 表紙だけ見ても「絵本」と分かる専用見た目になる

### Phase 7: テスト・回帰・手動確認をタスクとして固定する

#### Task 7-1: 純粋関数テストを先に固める

**Files**
- Modify: `omoide-ehon/src/__tests__/checkout.test.ts`
- Modify: `omoide-ehon/src/__tests__/validation.test.ts`
- Modify: `omoide-ehon/src/__tests__/prompts.test.ts`

**Steps**
1. checkout request の `initial` / `regenerate` 分岐テストを追加する
2. UUID / cuid バリデーションの正常系・異常系を追加する
3. style anchor prompt 注入テストを追加する

**Done When**
- DB なしで守れる契約が先に固定される

#### Task 7-2: ルート単位の回帰確認を追加する

**Files**
- Modify: `omoide-ehon/src/__tests__/checkout-route-regressions.test.ts`
- Create: `omoide-ehon/src/__tests__/shelf-api.test.ts`

**Steps**
1. 重複 initial 決済ブロックの回帰テストを維持する
2. 同一 interview でも regenerate は新規決済へ進めるテストを追加する
3. 同一 `sourceBookId` への重複 regenerate pending ブロックを追加する
4. shelf create / join / share API の正常系・404 系を追加する

**Done When**
- 本棚 API と決済 API の主要分岐が自動テストで落ちる

#### Task 7-3: 手動 QA シナリオを実行順で残す

**Files**
- Modify: `omoide-ehon/docs/plans/2026-04-10-picture-book-shelf-plan.md`
- Reference: `omoide-ehon/docs/stripe-local-testing.md`

**Steps**
1. `/shelf/new` から URL 発行
2. `/join/[joinToken]` から名前入力・interview 開始
3. 初回 checkout 完了後に本棚へ追加されることを確認
4. 再生成 checkout 完了後に成功時だけ棚が差し替わることを確認
5. 失敗ケースで旧版が残ることを確認
6. `/share/[uuid]` の既存個別共有が壊れていないことを確認
7. mobile 幅で単ページ表示になることを確認

**Done When**
- 実機確認の順番が明文化され、レビュー時に同じ手順を辿れる

---

## 推奨実装順

1. Task 1-1 から 1-4 で DB と共通契約を固める
2. Task 2-1 から 2-5 で API の入口を揃える
3. Task 3-1 から 3-5 で決済と再生成の中核ロジックを完成させる
4. Task 4-1 から 4-3 で非同期生成と本棚反映を安定化する
5. Task 5-1 から 5-3 で既存画面を新モデルに追従させる
6. Task 6-1 から 6-5 で新規 UI と体験改善を仕上げる
7. Task 7-1 から 7-3 で自動テストと手動 QA を閉じる

## 並行化しやすい単位

- Task 1 系完了後なら、Task 2 系と Task 4-1 は並行可能
- Task 3-1 完了後なら、Task 3-2 と Task 7-1 の一部は並行可能
- Task 5-2 と Task 6-4/6-5 は UI 実装として並行しやすいが、`BookSummary` 契約だけ先に固定する
- Task 6-1 / 6-2 / 6-3 のページ追加は API 契約確定後に分担しやすい

---

## GitHub Issue 粒度への分解

以下はそのまま Issue に起こせる単位。1 Issue は 1 PR で閉じられる責務に揃えている。

### Epic A: データモデルと契約の更新

#### Issue A-1: Prisma に Shelf / ShelfBook / regenerate 対応を追加する

**Scope**
- `schema.prisma` に `Shelf` / `ShelfBook` を追加
- `Interview` / `Book` / `Payment` を複数冊・再生成対応に更新
- migration 作成まで含む

**Main Files**
- `omoide-ehon/prisma/schema.prisma`
- `omoide-ehon/prisma/migrations/*/migration.sql`

**Depends On**
- なし

**Acceptance Criteria**
- migration 適用後に本棚、複数 Book、再生成元追跡を DB で表現できる
- `Book.interviewId` の unique 制約が除去されている
- `Payment.type` / `Payment.sourceBookId` が追加されている

#### Issue A-2: 共通型と validation を新契約に追従させる

**Scope**
- `BookSummary` / `ShelfWithBooks` / checkout request 型を更新
- UUID 検証を追加
- pure unit test を追加

**Main Files**
- `omoide-ehon/src/types/index.ts`
- `omoide-ehon/src/lib/validation.ts`
- `omoide-ehon/src/lib/checkout.ts`
- `omoide-ehon/src/__tests__/validation.test.ts`
- `omoide-ehon/src/__tests__/checkout.test.ts`

**Depends On**
- Issue A-1

**Acceptance Criteria**
- `isValidUuid()` が追加されている
- regenerate request の入力契約をユニットテストで固定できる
- `BookSummary.authorName` / `BookSummary.isLatest` が型に入っている

### Epic B: 本棚 API の追加

#### Issue B-1: 本棚作成 API を追加する

**Scope**
- `POST /api/shelves`
- 本棚名バリデーション
- `joinToken` / `shareUuid` を返す response 契約

**Main Files**
- `omoide-ehon/src/app/api/shelves/route.ts`
- `omoide-ehon/src/lib/validation.ts`

**Depends On**
- Issue A-1
- Issue A-2

**Acceptance Criteria**
- 本棚名を受けて `Shelf` が作成される
- 空文字や不正入力を 400 で返す
- フロントが必要な token/uuid を 1 response で受け取れる

#### Issue B-2: 参加 token 検証 API を追加する

**Scope**
- `GET /api/shelves/join/[joinToken]`
- UUID 検証
- 本棚名の返却

**Main Files**
- `omoide-ehon/src/app/api/shelves/join/[joinToken]/route.ts`

**Depends On**
- Issue B-1

**Acceptance Criteria**
- 有効 token で本棚名が返る
- 無効 UUID と未登録 token を 404 で返す

#### Issue B-3: 公開本棚 API を追加する

**Scope**
- `GET /api/share/shelf/[uuid]`
- latest + completed/partial のみ返却
- authorName 付きレスポンス

**Main Files**
- `omoide-ehon/src/app/api/share/shelf/[uuid]/route.ts`
- `omoide-ehon/src/types/index.ts`

**Depends On**
- Issue A-1
- Issue A-2

**Acceptance Criteria**
- `isLatest=true` かつ `completed|partial` の本だけ取得できる
- 本棚が空でも shelf 情報自体は返る

#### Issue B-4: 既存 share API に UUID バリデーションを入れる

**Scope**
- `GET /api/share/[uuid]`
- 無効 UUID の早期 reject
- 本棚 share route との責務分離

**Main Files**
- `omoide-ehon/src/app/api/share/[uuid]/route.ts`
- `omoide-ehon/src/__tests__/validation.test.ts`

**Depends On**
- Issue A-2

**Acceptance Criteria**
- `"shelf"` や `"new"` を UUID として受け付けない
- 既存 share の期限切れ・非公開ロジックは維持される

### Epic C: interview・checkout・webhook の再生成対応

#### Issue C-1: Interview 作成 API を shelf 参加対応にする

**Scope**
- `POST /api/interviews` で `shelfToken?` / `authorName?` を受ける
- shelf 参加時のみ `Interview.shelfId` を保存

**Main Files**
- `omoide-ehon/src/app/api/interviews/route.ts`
- `omoide-ehon/src/lib/schemas.ts`
- `omoide-ehon/src/__tests__/interview-flow.test.ts`

**Depends On**
- Issue A-1
- Issue B-2

**Acceptance Criteria**
- 通常作成導線はそのまま動く
- 参加導線では `shelfId` と `authorName` が保存される

#### Issue C-2: checkout の pure logic を regenerate 対応にする

**Scope**
- `validateCheckoutRequest`
- `initial` / `regenerate` の必須項目分岐
- 関連ユニットテスト

**Main Files**
- `omoide-ehon/src/lib/checkout.ts`
- `omoide-ehon/src/__tests__/checkout.test.ts`

**Depends On**
- Issue A-2

**Acceptance Criteria**
- initial は `interviewId` 必須
- regenerate は `bookId` 必須
- 不要フィールドを通さない

#### Issue C-3: checkout API を regenerate 対応にする

**Scope**
- `POST /api/checkout`
- initial / regenerate の重複 pending ブロック条件を分ける
- Stripe metadata / cancel_url / Payment 保存内容を更新

**Main Files**
- `omoide-ehon/src/app/api/checkout/route.ts`
- `omoide-ehon/src/__tests__/checkout-route-regressions.test.ts`

**Depends On**
- Issue C-1
- Issue C-2

**Acceptance Criteria**
- initial は `interviewId` 単位で pending をブロックする
- regenerate は `sourceBookId` 単位で pending をブロックする
- regenerate の cancel は `/book/[bookId]` に戻る

#### Issue C-4: Stripe webhook と payment processing を type 分岐対応にする

**Scope**
- webhook で `metadata.type` を解釈
- `processPaymentAndGenerateBook` を initial/regenerate 両対応にする
- `Book.authorName` コピーと複数冊作成を実装する

**Main Files**
- `omoide-ehon/src/app/api/webhooks/stripe/route.ts`
- `omoide-ehon/src/lib/processPayment.ts`

**Depends On**
- Issue A-1
- Issue C-3

**Acceptance Criteria**
- 1 interview に複数冊の Book を作成できる
- regenerate 時は旧 Book の `authorName` が引き継がれる
- 既存 webhook idempotency は壊れない

#### Issue C-5: checkout success 画面を regenerate 表示に対応させる

**Scope**
- `regen=true` の表示切替
- verify 後の `/generate/[bookId]` 遷移維持

**Main Files**
- `omoide-ehon/src/app/checkout/success/page.tsx`
- `omoide-ehon/src/lib/checkout.ts`

**Depends On**
- Issue C-3

**Acceptance Criteria**
- regenerate 時だけ文言が「再生成中」に変わる
- 遷移先は初回も再生成も `/generate/[bookId]`

### Epic D: 画像生成と本棚差し替え

#### Issue D-1: `geminiImage.ts` に style anchor 方式を入れる

**Scope**
- page 0 先行生成
- page 1 以降へ prompt 注入
- pure test 追加

**Main Files**
- `omoide-ehon/src/lib/geminiImage.ts`
- `omoide-ehon/src/__tests__/prompts.test.ts`

**Depends On**
- Issue A-2

**Acceptance Criteria**
- 公開シグネチャを変えずに style anchor を適用できる
- テストで prompt 注入を確認できる

#### Issue D-2: 画像生成完了時に shelf へ自動追加する

**Scope**
- `completed` / `partial` のみ `ShelfBook` 反映
- shelf 未参加の Book はスキップ

**Main Files**
- `omoide-ehon/src/lib/geminiImage.ts`

**Depends On**
- Issue B-3
- Issue C-4

**Acceptance Criteria**
- 初回生成成功時に shelf 参加本だけ棚に追加される
- `failed` は棚に載らない

#### Issue D-3: 再生成成功時だけ旧版から新版へ棚を差し替える

**Scope**
- `isLatest` 切替
- `ShelfBook` 差し替え
- transaction 化

**Main Files**
- `omoide-ehon/src/lib/geminiImage.ts`

**Depends On**
- Issue D-2

**Acceptance Criteria**
- 成功時だけ旧版が `isLatest=false` になる
- 失敗時は旧版がそのまま残る
- 差し替え処理が `prisma.$transaction()` にまとまっている

### Epic E: 既存画面の追従

#### Issue E-1: latest book 解決に既存画面と API を追従させる

**Scope**
- `Interview.book` 前提の検索を `isLatest=true` 前提へ置換
- style-select / plan-select / books API の回帰修正

**Main Files**
- `omoide-ehon/src/app/style-select/[interviewId]/page.tsx`
- `omoide-ehon/src/app/plan-select/[interviewId]/page.tsx`
- `omoide-ehon/src/app/api/books/route.ts`
- `omoide-ehon/src/app/api/books/[bookId]/route.ts`

**Depends On**
- Issue A-1
- Issue C-4

**Acceptance Criteria**
- 再生成後に既存導線が必ず最新版へ着地する

#### Issue E-2: `/library` を latest only の棚表示に変更する

**Scope**
- `isLatest=true` のみ表示
- 木製本棚レイアウトへの変更

**Main Files**
- `omoide-ehon/src/app/library/page.tsx`
- `omoide-ehon/src/components/BookCard.tsx`
- `omoide-ehon/src/app/globals.css`

**Depends On**
- Issue A-2
- Issue E-1

**Acceptance Criteria**
- 旧版が library に表示されない
- 0 冊時と複数冊時の表示が整っている

#### Issue E-3: `/book/[bookId]` から再生成を開始できるようにする

**Scope**
- regenerate CTA 追加
- regenerate checkout request の接続

**Main Files**
- `omoide-ehon/src/app/book/[bookId]/page.tsx`
- `omoide-ehon/src/components/BookViewer.tsx`

**Depends On**
- Issue C-3
- Issue E-1

**Acceptance Criteria**
- completed/partial の本から再生成フローを開始できる
- generating の本は従来通り `/generate/[bookId]` に飛ぶ

### Epic F: 新規ページと閲覧体験

#### Issue F-1: `/shelf/new` を追加する

**Scope**
- 本棚名入力
- 本棚作成
- URL 表示とコピー UI

**Main Files**
- `omoide-ehon/src/app/shelf/new/page.tsx`
- `omoide-ehon/src/components/ShelfCreateForm.tsx`

**Depends On**
- Issue B-1

**Acceptance Criteria**
- 本棚作成後に参加 URL / 閲覧 URL を同画面で見られる

#### Issue F-2: `/join/[joinToken]` を追加する

**Scope**
- 本棚名確認
- 作者名入力
- interview 開始

**Main Files**
- `omoide-ehon/src/app/join/[joinToken]/page.tsx`
- `omoide-ehon/src/components/ShelfJoinForm.tsx`

**Depends On**
- Issue B-2
- Issue C-1

**Acceptance Criteria**
- join URL から shelf 付き interview を開始できる

#### Issue F-3: `/shelf/[shareUuid]` を追加する

**Scope**
- 公開本棚の一覧画面
- authorName / title / cover 表示
- 各本への遷移

**Main Files**
- `omoide-ehon/src/app/shelf/[shareUuid]/page.tsx`
- `omoide-ehon/src/components/ShelfBookGrid.tsx`

**Depends On**
- Issue B-3

**Acceptance Criteria**
- 完成済みの本だけ一覧に出る
- 0 冊時の空 state がある

#### Issue F-4: `BookViewer` を 3D 見開き化する

**Scope**
- 見開きレイアウト
- モバイル単ページ fallback
- ページめくりアニメーション

**Main Files**
- `omoide-ehon/src/components/BookViewer.tsx`
- `omoide-ehon/src/app/globals.css`

**Depends On**
- Issue E-3

**Acceptance Criteria**
- desktop は見開き、mobile は単ページで読める
- 既存のページ遷移・スワイプ・ナレーション導線が壊れない

#### Issue F-5: 表紙を専用絵本カバー UI にする

**Scope**
- 先頭画像を使った cover
- タイトル帯、装飾枠、紙/布の質感

**Main Files**
- `omoide-ehon/src/components/BookViewer.tsx`
- `omoide-ehon/src/app/globals.css`

**Depends On**
- Issue F-4

**Acceptance Criteria**
- cover 単体で本文と異なる専用ビジュアルになっている
- 画像なし時の代替表示がある

### Epic G: 回帰テストと QA

#### Issue G-1: 本棚 API / regenerate 決済の自動テストを追加する

**Scope**
- shelf API test
- regenerate pending block test
- latest 切替に関わる回帰テスト

**Main Files**
- `omoide-ehon/src/__tests__/checkout-route-regressions.test.ts`
- `omoide-ehon/src/__tests__/shelf-api.test.ts`

**Depends On**
- Issue B-3
- Issue C-4
- Issue D-3

**Acceptance Criteria**
- 本棚 API と regenerate 決済の主要分岐が自動テスト化されている

#### Issue G-2: 手動 QA シナリオを確定して検証結果を残す

**Scope**
- 本棚作成から閲覧までの通し確認
- 再生成成功/失敗シナリオ確認
- 個別 share の回帰確認
- mobile fallback 確認

**Main Files**
- `omoide-ehon/docs/plans/2026-04-10-picture-book-shelf-plan.md`
- `omoide-ehon/docs/stripe-local-testing.md`

**Depends On**
- Epic B から F が完了

**Acceptance Criteria**
- 手動 QA 手順が残っている
- 実施結果をレビュー時に共有できる

---

## 起票順の推奨

1. A-1
2. A-2
3. B-1, B-3, C-2, D-1
4. B-2, B-4, C-1
5. C-3, C-4, C-5
6. D-2, D-3, E-1
7. E-2, E-3, F-1, F-2, F-3
8. F-4, F-5
9. G-1, G-2

---

## GitHub Issue 本文テンプレート

以下は GitHub Issue にそのまま貼れる形式。

### A-1

**Title**
`Prisma に Shelf / ShelfBook / regenerate 対応を追加する`

**Body**

```md
## 概要
本棚機能と再生成フローを支えるため、Prisma スキーマを拡張する。

## スコープ
- [ ] `Shelf` / `ShelfBook` を追加する
- [ ] `Interview` を `shelfId` / `authorName` / `books[]` 対応にする
- [ ] `Book` を複数冊対応にし、`authorName` / `isLatest` / `shelfBooks` を追加する
- [ ] `isLatest=true` を `interviewId` ごとに 1 冊へ制限する部分ユニークインデックスを migration に含める
- [ ] `Payment` に `type` / `sourceBookId` を追加する
- [ ] migration を作成する

## 対象ファイル
- `omoide-ehon/prisma/schema.prisma`
- `omoide-ehon/prisma/migrations/*/migration.sql`

## 完了条件
- [ ] 本棚、複数 Book、再生成元追跡を DB で表現できる
- [ ] `Book.interviewId` の unique 制約が除去されている
- [ ] `Book(interviewId) WHERE isLatest = 1` の制約が SQL に入っている
- [ ] `Payment.type` / `Payment.sourceBookId` が使える

## 依存
- なし
```

### A-2

**Title**
`共通型と validation を新契約に追従させる`

**Body**

```md
## 概要
本棚・再生成対応に合わせて型定義と入力バリデーションを更新する。

## スコープ
- [ ] `BookSummary` に `authorName` / `isLatest` を追加する
- [ ] `Shelf` / `ShelfWithBooks` の型を追加する
- [ ] checkout request 型を `initial` / `regenerate` 両対応にする
- [ ] `isValidUuid()` を追加する
- [ ] pure unit test を追加する

## 対象ファイル
- `omoide-ehon/src/types/index.ts`
- `omoide-ehon/src/lib/validation.ts`
- `omoide-ehon/src/lib/checkout.ts`
- `omoide-ehon/src/__tests__/validation.test.ts`
- `omoide-ehon/src/__tests__/checkout.test.ts`

## 完了条件
- [ ] `isValidUuid()` が追加されている
- [ ] regenerate request の入力契約がテストで固定されている
- [ ] `BookSummary.authorName` / `BookSummary.isLatest` が型に入っている

## 依存
- A-1
```

### B-1

**Title**
`本棚作成 API を追加する`

**Body**

```md
## 概要
幹事が本棚を作成し、参加 URL と閲覧 URL の元になる token/uuid を発行できるようにする。

## スコープ
- [ ] `POST /api/shelves` を追加する
- [ ] 本棚名バリデーションを実装する
- [ ] `joinToken` / `shareUuid` を返す response 契約を決める

## 対象ファイル
- `omoide-ehon/src/app/api/shelves/route.ts`
- `omoide-ehon/src/lib/validation.ts`

## 完了条件
- [ ] 本棚名を受けて `Shelf` が作成される
- [ ] 空文字や不正入力を 400 で返す
- [ ] フロントが必要な token/uuid を 1 response で受け取れる

## 依存
- A-1
- A-2
```

### B-2

**Title**
`参加 token 検証 API を追加する`

**Body**

```md
## 概要
参加 URL から本棚名を引けるようにし、join 画面の事前検証に使える API を追加する。

## スコープ
- [ ] `GET /api/shelves/join/[joinToken]` を追加する
- [ ] `joinToken` を UUID として検証する
- [ ] 本棚名を返す

## 対象ファイル
- `omoide-ehon/src/app/api/shelves/join/[joinToken]/route.ts`

## 完了条件
- [ ] 有効 token で本棚名が返る
- [ ] 無効 UUID と未登録 token を 404 で返す

## 依存
- B-1
```

### B-3

**Title**
`公開本棚 API を追加する`

**Body**

```md
## 概要
閲覧 URL から本棚内の完成済み絵本一覧を取得できる API を追加する。

## スコープ
- [ ] `GET /api/share/shelf/[uuid]` を追加する
- [ ] `isLatest=true` かつ `completed|partial` の本だけ返す
- [ ] authorName 付きレスポンスを返す

## 対象ファイル
- `omoide-ehon/src/app/api/share/shelf/[uuid]/route.ts`
- `omoide-ehon/src/types/index.ts`

## 完了条件
- [ ] 完成済みの最新版だけ取得できる
- [ ] 本棚が空でも shelf 情報自体は返る

## 依存
- A-1
- A-2
```

### B-4

**Title**
`既存 share API に UUID バリデーションを入れる`

**Body**

```md
## 概要
個別共有 API が無効文字列を誤って受理しないように UUID 検証を追加し、App Router の静的 route 優先と合わせて責務を明確にする。

## スコープ
- [ ] `GET /api/share/[uuid]` に UUID 検証を追加する
- [ ] 無効 UUID の早期 reject を入れる
- [ ] 本棚 share route との責務を明確にする

## 対象ファイル
- `omoide-ehon/src/app/api/share/[uuid]/route.ts`
- `omoide-ehon/src/__tests__/validation.test.ts`

## 完了条件
- [ ] `"shelf"` や `"new"` のような無効文字列を UUID として受け付けない
- [ ] 既存の期限切れ・非公開ロジックは維持される

## 依存
- A-2
```

### C-1

**Title**
`Interview 作成 API を shelf 参加対応にする`

**Body**

```md
## 概要
参加 URL 経由で interview を開始したときに、`shelfId` と `authorName` を保存できるようにする。

## スコープ
- [ ] `POST /api/interviews` で `shelfToken?` / `authorName?` を受ける
- [ ] shelf 参加時のみ `Interview.shelfId` を保存する
- [ ] 通常 interview 開始導線を維持する

## 対象ファイル
- `omoide-ehon/src/app/api/interviews/route.ts`
- `omoide-ehon/src/lib/schemas.ts`
- `omoide-ehon/src/__tests__/interview-flow.test.ts`

## 完了条件
- [ ] 通常導線はそのまま動く
- [ ] 参加導線では `shelfId` と `authorName` が保存される

## 依存
- A-1
- B-2
```

### C-2

**Title**
`checkout の pure logic を regenerate 対応にする`

**Body**

```md
## 概要
checkout の入力契約を initial/regenerate の 2 系統に分け、純粋関数レベルで固定する。

## スコープ
- [ ] `validateCheckoutRequest` を regenerate 対応にする
- [ ] `initial` / `regenerate` の必須項目を分岐する
- [ ] 関連ユニットテストを追加する

## 対象ファイル
- `omoide-ehon/src/lib/checkout.ts`
- `omoide-ehon/src/__tests__/checkout.test.ts`

## 完了条件
- [ ] initial は `interviewId` 必須
- [ ] regenerate は `bookId` 必須
- [ ] 不要フィールドを通さない

## 依存
- A-2
```

### C-3

**Title**
`checkout API を regenerate 対応にする`

**Body**

```md
## 概要
checkout API を初回購入と再生成購入の両方に対応させる。

## スコープ
- [ ] `POST /api/checkout` を regenerate 対応にする
- [ ] initial / regenerate の重複 pending ブロック条件を分ける
- [ ] Stripe metadata / cancel_url / Payment 保存内容を更新する

## 対象ファイル
- `omoide-ehon/src/app/api/checkout/route.ts`
- `omoide-ehon/src/__tests__/checkout-route-regressions.test.ts`

## 完了条件
- [ ] initial は `interviewId` 単位で pending をブロックする
- [ ] regenerate は `sourceBookId` 単位で pending をブロックする
- [ ] regenerate の cancel は `/book/[bookId]` に戻る

## 依存
- C-1
- C-2
```

### C-4

**Title**
`Stripe webhook と payment processing を type 分岐対応にする`

**Body**

```md
## 概要
webhook と決済後処理を initial/regenerate 両対応にし、1 interview に複数冊の Book を作れるようにする。

## スコープ
- [ ] webhook で `metadata.type` を解釈する
- [ ] `processPaymentAndGenerateBook` を initial/regenerate 両対応にする
- [ ] `Book.authorName` コピーと複数冊作成を実装する
- [ ] regenerate 元 `Book` 不在時の guard を入れる

## 対象ファイル
- `omoide-ehon/src/app/api/webhooks/stripe/route.ts`
- `omoide-ehon/src/lib/processPayment.ts`

## 完了条件
- [ ] 1 interview に複数冊の Book を作成できる
- [ ] regenerate 時は旧 Book の `authorName` が引き継がれる
- [ ] 旧 Book が見つからない regenerate は早期失敗する
- [ ] 既存 webhook idempotency は壊れない

## 依存
- A-1
- C-3
```

### C-5

**Title**
`checkout success 画面を regenerate 表示に対応させる`

**Body**

```md
## 概要
再生成 checkout 後に、success 画面の文言を regenerate 用に切り替える。

## スコープ
- [ ] `regen=true` の表示切替を追加する
- [ ] verify 後の `/generate/[bookId]` 遷移は維持する

## 対象ファイル
- `omoide-ehon/src/app/checkout/success/page.tsx`
- `omoide-ehon/src/lib/checkout.ts`

## 完了条件
- [ ] regenerate 時だけ文言が「再生成中」に変わる
- [ ] 遷移先は初回も再生成も `/generate/[bookId]`

## 依存
- C-3
```

### D-1

**Title**
`geminiImage.ts に style anchor 方式を入れる`

**Body**

```md
## 概要
ページ 0 を style anchor とし、後続ページの prompt に注入することで、絵柄の一貫性を改善する。

## スコープ
- [ ] page 0 を先行生成する
- [ ] page 1 以降へ style anchor prompt を注入する
- [ ] pure test を追加する

## 対象ファイル
- `omoide-ehon/src/lib/geminiImage.ts`
- `omoide-ehon/src/__tests__/prompts.test.ts`

## 完了条件
- [ ] 公開シグネチャを変えずに style anchor を適用できる
- [ ] テストで prompt 注入を確認できる

## 依存
- A-2
```

### D-2

**Title**
`画像生成結果を processPayment に返し、shelf 反映を分離する`

**Body**

```md
## 概要
画像生成責務と本棚更新責務を分離し、成功時だけ processPayment 側で shelf 参加本を反映する。

## スコープ
- [ ] `geminiImage.ts` は最終 status を返すだけに留める
- [ ] `completed` / `partial` のみ `processPayment.ts` 側で `ShelfBook` に反映する
- [ ] shelf 未参加の Book はスキップする

## 対象ファイル
- `omoide-ehon/src/lib/geminiImage.ts`
- `omoide-ehon/src/lib/processPayment.ts`

## 完了条件
- [ ] 初回生成成功時に shelf 参加本だけ棚に追加される
- [ ] `geminiImage.ts` が Interview / ShelfBook を直接触らない
- [ ] `failed` は棚に載らない

## 依存
- B-3
- C-4
```

### D-3

**Title**
`再生成成功時だけ旧版から新版へ棚を差し替える`

**Body**

```md
## 概要
再生成に成功した場合のみ、旧版から新版へ本棚表示を切り替える。

## スコープ
- [ ] `isLatest` を切り替える
- [ ] `ShelfBook` を差し替える
- [ ] 一連の更新を transaction 化する
- [ ] transaction 内で latest 競合 guard を入れる

## 対象ファイル
- `omoide-ehon/src/lib/processPayment.ts`

## 完了条件
- [ ] 成功時だけ旧版が `isLatest=false` になる
- [ ] 失敗時は旧版がそのまま残る
- [ ] 差し替え処理が `prisma.$transaction()` にまとまっている
- [ ] `isLatest=true` が 2 冊同時に残らない

## 依存
- D-2
```

### E-1

**Title**
`latest book 解決に既存画面と API を追従させる`

**Body**

```md
## 概要
既存画面と API の `Interview.book` 前提を廃止し、`isLatest=true` ベースの最新本解決に揃える。

## スコープ
- [ ] `Interview.book` 前提の検索を `isLatest=true` 前提へ置換する
- [ ] style-select / plan-select / books API の回帰修正を行う

## 対象ファイル
- `omoide-ehon/src/app/style-select/[interviewId]/page.tsx`
- `omoide-ehon/src/app/plan-select/[interviewId]/page.tsx`
- `omoide-ehon/src/app/api/books/route.ts`
- `omoide-ehon/src/app/api/books/[bookId]/route.ts`

## 完了条件
- [ ] 再生成後に既存導線が必ず最新版へ着地する

## 依存
- A-1
- C-4
```

### E-2

**Title**
`/library を latest only の棚表示に変更する`

**Body**

```md
## 概要
library から旧版を排除し、最新本だけを見せる棚表示へ更新する。

## スコープ
- [ ] `isLatest=true` のみ表示する
- [ ] 木製本棚レイアウトへ変更する

## 対象ファイル
- `omoide-ehon/src/app/library/page.tsx`
- `omoide-ehon/src/components/BookCard.tsx`
- `omoide-ehon/src/app/globals.css`

## 完了条件
- [ ] 旧版が library に表示されない
- [ ] 0 冊時と複数冊時の表示が整っている

## 依存
- A-2
- E-1
```

### E-3

**Title**
`/book/[bookId] から再生成を開始できるようにする`

**Body**

```md
## 概要
本の詳細画面から、そのまま再生成 checkout を開始できるようにする。

## スコープ
- [ ] regenerate CTA を追加する
- [ ] regenerate checkout request を接続する
- [ ] 旧版には CTA を出さない

## 対象ファイル
- `omoide-ehon/src/app/book/[bookId]/page.tsx`
- `omoide-ehon/src/components/BookViewer.tsx`

## 完了条件
- [ ] completed/partial の本から再生成フローを開始できる
- [ ] `isLatest=false` の旧版には再生成 CTA が表示されない
- [ ] generating の本は従来通り `/generate/[bookId]` に飛ぶ

## 依存
- C-3
- E-1
```

### F-1

**Title**
`/shelf/new を追加する`

**Body**

```md
## 概要
幹事が本棚を作成し、参加 URL と閲覧 URL をその場で取得できる画面を追加する。

## スコープ
- [ ] 本棚名入力フォームを作る
- [ ] 本棚作成 API につなぐ
- [ ] URL 表示とコピー UI を作る

## 対象ファイル
- `omoide-ehon/src/app/shelf/new/page.tsx`
- `omoide-ehon/src/components/ShelfCreateForm.tsx`

## 完了条件
- [ ] 本棚作成後に参加 URL / 閲覧 URL を同画面で見られる

## 依存
- B-1
```

### F-2

**Title**
`/join/[joinToken] を追加する`

**Body**

```md
## 概要
参加 URL 経由で作者名を入力し、shelf 付き interview を開始できる画面を追加する。

## スコープ
- [ ] 本棚名確認 UI を作る
- [ ] 作者名入力 UI を作る
- [ ] interview 開始へ接続する

## 対象ファイル
- `omoide-ehon/src/app/join/[joinToken]/page.tsx`
- `omoide-ehon/src/components/ShelfJoinForm.tsx`

## 完了条件
- [ ] join URL から shelf 付き interview を開始できる

## 依存
- B-2
- C-1
```

### F-3

**Title**
`/shelf/[shareUuid] を追加する`

**Body**

```md
## 概要
公開本棚の閲覧ページを追加し、完成済みの絵本一覧を authorName 付きで見せる。

## スコープ
- [ ] 公開本棚の一覧画面を作る
- [ ] authorName / title / cover を表示する
- [ ] `authorName = null` を「匿名」で表示する
- [ ] 各本への遷移を追加する

## 対象ファイル
- `omoide-ehon/src/app/shelf/[shareUuid]/page.tsx`
- `omoide-ehon/src/components/ShelfBookGrid.tsx`

## 完了条件
- [ ] 完成済みの本だけ一覧に出る
- [ ] 0 冊時の空 state がある
- [ ] 無名ユーザーの表示文言が固定されている

## 依存
- B-3
```

### F-4

**Title**
`BookViewer を 3D 見開き化する`

**Body**

```md
## 概要
単ページ切替の BookViewer を 3D 見開き UI に置き換える。

## スコープ
- [ ] 見開きレイアウトを作る
- [ ] モバイル単ページ fallback を入れる
- [ ] ページめくりアニメーションを追加する
- [ ] narration の左右ページ紐付けを固定する

## 対象ファイル
- `omoide-ehon/src/components/BookViewer.tsx`
- `omoide-ehon/src/app/globals.css`

## 完了条件
- [ ] desktop は見開き、mobile は単ページで読める
- [ ] 既存のページ遷移・スワイプ・ナレーション導線が壊れない
- [ ] narration が左右どちらのページに紐づくか説明できる

## 依存
- E-3
```

### F-5

**Title**
`表紙を専用絵本カバー UI にする`

**Body**

```md
## 概要
BookViewer の表紙を、本文とは別の専用カバー表現に切り替える。

## スコープ
- [ ] 先頭画像を使った cover を作る
- [ ] タイトル帯、装飾枠、紙/布の質感を追加する
- [ ] 画像なし時の代替表示を用意する

## 対象ファイル
- `omoide-ehon/src/components/BookViewer.tsx`
- `omoide-ehon/src/app/globals.css`

## 完了条件
- [ ] cover 単体で本文と異なる専用ビジュアルになっている
- [ ] 画像なし時の代替表示がある

## 依存
- F-4
```

### G-1

**Title**
`本棚 API / regenerate 決済の自動テストを追加する`

**Body**

```md
## 概要
本棚 API と regenerate 決済の主要分岐を自動テストでカバーする。

## スコープ
- [ ] shelf API test を追加する
- [ ] regenerate pending block test を追加する
- [ ] latest 切替に関わる回帰テストを追加する

## 対象ファイル
- `omoide-ehon/src/__tests__/checkout-route-regressions.test.ts`
- `omoide-ehon/src/__tests__/shelf-api.test.ts`

## 完了条件
- [ ] 本棚 API と regenerate 決済の主要分岐が自動テスト化されている

## 依存
- B-3
- C-4
- D-3
```

### G-2

**Title**
`手動 QA シナリオを確定して検証結果を残す`

**Body**

```md
## 概要
本棚作成から閲覧、再生成成功/失敗、既存 share 回帰までの手動 QA を整理し、結果を残せる状態にする。

## スコープ
- [ ] 本棚作成から閲覧までの通し確認を定義する
- [ ] 再生成成功/失敗シナリオ確認を定義する
- [ ] 個別 share の回帰確認を含める
- [ ] mobile fallback 確認を含める

## 対象ファイル
- `omoide-ehon/docs/plans/2026-04-10-picture-book-shelf-plan.md`
- `omoide-ehon/docs/stripe-local-testing.md`

## 完了条件
- [ ] 手動 QA 手順が残っている
- [ ] 実施結果をレビュー時に共有できる

## 依存
- Epic B から F が完了
```

---

## GitHub Issue 起票自動化

Issue 本文テンプレートを手作業でコピペせず、そのまま `gh issue create` まで落とせるように、生成スクリプトも用意した。

### 追加済みスクリプト

- `omoide-ehon/scripts/create-picture-book-shelf-issues.ps1`

### スクリプトの役割

- この計画ファイルの `## GitHub Issue 本文テンプレート` セクションを読み取る
- `A-1` から `G-2` までの Issue 本文 `.md` を自動生成する
- dry-run では `gh issue create --title ... --body-file ...` のコマンド一覧を表示する
- `-Create` を付けた場合だけ実際に GitHub Issue を起票する

### 生成先

- `omoide-ehon/docs/issues/2026-04-10-picture-book-shelf/`

生成される本文ファイル:

- `a-1.md`
- `a-2.md`
- `b-1.md`
- `b-2.md`
- `b-3.md`
- `b-4.md`
- `c-1.md`
- `c-2.md`
- `c-3.md`
- `c-4.md`
- `c-5.md`
- `d-1.md`
- `d-2.md`
- `d-3.md`
- `e-1.md`
- `e-2.md`
- `e-3.md`
- `f-1.md`
- `f-2.md`
- `f-3.md`
- `f-4.md`
- `f-5.md`
- `g-1.md`
- `g-2.md`

### 使い方

#### 1. 本文ファイル生成 + 起票コマンド一覧の確認

```powershell
powershell -NoProfile -Command "& 'C:\Users\s1598\storybook-app\omoide-ehon\scripts\create-picture-book-shelf-issues.ps1'"
```

期待する結果:

- `docs/issues/2026-04-10-picture-book-shelf/` に 24 件の本文ファイルが生成される
- 各 Issue に対応する `gh issue create` コマンドが標準出力に並ぶ

#### 2. 実際に GitHub Issue を起票する

```powershell
powershell -NoProfile -Command "& 'C:\Users\s1598\storybook-app\omoide-ehon\scripts\create-picture-book-shelf-issues.ps1' -Create"
```

期待する結果:

- 生成済み本文ファイルを使って、`A-1` から `G-2` まで順番に Issue が起票される

### 起票前提

- `gh` CLI が利用可能であること
- `gh auth status` が通ること
- 現在の作業ディレクトリが、Issue を起票したい GitHub リポジトリ配下であること
- `gh issue create` の対象 repo は、その時点の Git リモート設定に従う

### 運用メモ

- テンプレート本文を修正した場合は、必ずこのスクリプトを再実行して本文ファイルを再生成する
- 先に dry-run を実行して、タイトルや本文、Issue 数が想定通りか確認してから `-Create` を付ける
- 生成ファイルはレビュー用・再実行用のキャッシュとして保持してよい

---

## Future Issues

### Future-1: `/shelf/new` と `/api/shelves` にレートリミットを追加する

- 背景: 認証なしで本棚を作成できるため、スパムで SQLite ファイルが肥大する余地がある
- 今回スコープ外にした理由: 課金導線・本棚反映・再生成整合性の実装を優先したため
- 次回着手時の最低条件:
  - `POST /api/shelves` に IP またはクライアント識別子単位の作成頻度制限を入れる
  - `/shelf/new` でも同じ制限に沿ったエラー表示を返す
  - レート制限超過時の監査ログまたは計測ポイントを残す
