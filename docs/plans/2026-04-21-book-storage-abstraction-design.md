# Book Storage Abstraction Design

## Goal

`sqlite + public/books/...` に固定された現在の画像保存モデルを、将来 remote storage へ差し替え可能な契約へ整理する。今回のスコープでは本番 storage への切替は行わず、local 実装を残したまま、永続化モデルと read/write/delete の境界を正しく定義する。

## Current Problems

- `src/lib/geminiImage.ts` が `fs` を直接使って `public/books/<bookId>` へ書き込んでいる
- `src/app/api/books/[bookId]/route.ts` がローカル filesystem を直接削除している
- `Page.imagePath` に表示用 URL を保持しており、保存実体を指す安定キーがない
- `src/lib/bookResponse.ts`、`src/app/api/books/route.ts`、`src/app/api/share/[uuid]/route.ts`、`src/app/library/page.tsx`、`src/app/share/[uuid]/page.tsx` が `imagePath` をそのまま表示用 URL として前提にしている
- 将来 CDN、署名 URL、別 bucket、別 base path に変えたときに、既存レコードの再解決・削除・移行が困難

## Non-Goals

- 今回は Prisma datasource を SQLite から移行しない
- remote storage driver の本実装は追加しない
- 既存画像の一括 backfill は今回実施しない

## Chosen Approach

画像保存を `storageKey` ベースへ切り替え、表示用 URL はレスポンス生成時に storage から解決する。

- Prisma `Page` に `imageStorageKey String?` を追加する
- `Page.imagePath` は移行期間の fallback として残す
- 新規保存では `imageStorageKey` を正本として書く
- 読み出しでは `imageStorageKey` があれば storage で URL 解決し、なければ既存 `imagePath` を返す
- 削除では `imageStorageKey` ベースの削除を優先しつつ、旧 `public/books/<bookId>` cleanup を残す

この形なら local 実装でも remote 実装でも、DB に残る正本は変わらない。

## Data Contract

### Prisma

`Page` に次の列を追加する。

- `imageStorageKey String?`

扱いは次の通り。

- `imageStorageKey`: 保存実体を指す永続キー。正本。
- `imagePath`: 移行期間の互換用 URL。旧データ読取の fallback。

### Storage Interface

`src/lib/storage/bookAssetStorage.ts`

```ts
export interface SavePageImageInput {
  bookId: string;
  pageId: string;
  bytes: Buffer;
  contentType: string;
}

export interface SavePageImageResult {
  storageKey: string;
}

export interface BookAssetStorage {
  savePageImage(input: SavePageImageInput): Promise<SavePageImageResult>;
  resolvePageImageUrl(storageKey: string): string;
  deleteBookAssets(bookId: string): Promise<void>;
}
```

設計上の意図:

- `savePageImage` は URL を返さない。永続化の正本は `storageKey` だけにする
- `resolvePageImageUrl` が表示 URL の責務を持つ
- `deleteBookAssets` は book 単位で冪等に動く

### Local Driver

`src/lib/storage/localBookAssetStorage.ts`

- `storageKey` は `books/<bookId>/pages/<pageId>.png`
- 実ファイルは `public/<storageKey>` に書く
- `resolvePageImageUrl` は `/${storageKey}` を返す
- `deleteBookAssets` は `public/books/<bookId>` を削除し、対象不存在なら何もしない

page id ベースにする理由:

- page index の付け替えや将来の再生成でもキー衝突を避けやすい
- remote storage へ移ってもキー命名の意味が崩れにくい

## Read Path Changes

### Book DTO

`src/lib/bookResponse.ts` を storage-aware にする。

- `toPageResponse` は `page.imageStorageKey` を優先して URL 解決
- `imageStorageKey` がない場合だけ `imagePath` を返す

これにより、個別 book API と share API は同じルールで画像 URL を返せる。

### Library / Shelf Summaries

一覧系は Prisma query の段階で `imageStorageKey` と `imagePath` の両方を読む。

- `src/app/api/books/route.ts`
- `src/app/library/page.tsx`
- `src/app/api/share/shelf/[uuid]/route.ts`
- `src/app/shelf/[shareUuid]/page.tsx`

cover image は次の優先順位で解決する。

1. `imageStorageKey` を storage で URL 解決
2. fallback として `imagePath`
3. なければ `null`

## Write Path Changes

### Image Generation

`src/lib/geminiImage.ts`

- `fs.mkdirSync` / `fs.writeFileSync` を削除
- Gemini から得た bytes を storage へ渡す
- Prisma `Page` 更新時は `imageStorageKey` を保存する
- `imagePath` は新規保存では書かない

### Deletion

`src/app/api/books/[bookId]/route.ts`

- local filesystem 直削除をやめる
- `storage.deleteBookAssets(bookId)` を呼ぶ
- 旧データ cleanup を local driver に閉じ込める

## Migration Strategy

今回は dual-read で移行する。

- 新規生成: `imageStorageKey` のみ保存
- 既存レコード読取: `imageStorageKey ?? imagePath`
- 削除: `imageStorageKey` ベースを優先しつつ、local driver が旧フォルダ削除も吸収

これにより、既存 DB を一括 backfill しなくても新旧データが共存できる。

将来 remote storage へ移す場合は次の順で進める。

1. remote driver 実装を追加
2. 新規生成を remote driver へ切替
3. 必要なら旧 local 画像を backfill
4. fallback としての `imagePath` を撤去

## Failure Handling

- `deleteBookAssets` は冪等にする
- driver 未知値は起動時に fail-fast する
- 保存失敗時は `imageStatus=failed` へ倒し、既存の placeholder fallback を維持する
- storage 解決失敗が起きないよう、`resolvePageImageUrl` は pure function として扱う

## Observability

最低限、次をログに残せる形にする。

- driver 名
- 保存した `bookId` / `pageId`
- 生成された `storageKey`
- 削除対象 `bookId`
- 削除失敗時の error

本番向け remote driver 実装時に、ここへ request id や provider response を足せるようにする。

## Acceptance Criteria

- `src/lib/geminiImage.ts` が `fs` を直接触らない
- `src/app/api/books/[bookId]/route.ts` が `fs.rmSync` を直接呼ばない
- `BookResponse` と一覧系 cover image が `imageStorageKey` 優先で URL 解決する
- `imageStorageKey` のある新規データと、`imagePath` しかない旧データの両方を表示できる
- unknown `BOOK_STORAGE_DRIVER` はアプリ起動時または module 初期化時に明示的に失敗する
- local driver 実装以外の storage 依存は `src/lib/storage` 配下に閉じる

## Risks

- `imagePath` fallback を残す期間は read path が二重になる
- cover image 解決ロジックを一覧系へ広げ忘れると、一部画面だけ旧データ前提のまま残る
- `tsc --noEmit` は現在メモリ不足で落ちているため、型検証の完了には別途環境整理が必要
