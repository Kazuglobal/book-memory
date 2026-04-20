# 計画: 絵本の文章量増加 + テキスト編集機能

## Context

おもいで絵本アプリでは、Geminiが生成する絵本の各ページが「1ページ40文字以内」に制限されており、1-2文程度の非常に短い文章しか生成されない。また、生成後の絵本は読み取り専用で、タイトルや本文を修正する手段がない。

この変更により：
1. 文章量を増やし、より豊かなストーリーテリングを実現する
2. 生成後のタイトル・本文をユーザーが編集できるようにする

今回の実装では、見開きレイアウトを壊さないことを優先し、`text` の上限は保守的に設定する。Geminiへの指示は 100〜150 文字程度まで広げるが、保存可能な最大文字数は UI の収まりを踏まえて 180 文字とする。300 文字は現在の固定レイアウトでは破綻リスクが高いため採用しない。

---

## Phase 1: 文章量の増加

### 1-1. プロンプトの文字数制限を緩和

**ファイル:** `src/lib/prompts.ts`

```diff
- 各ページの本文: やさしい日本語、1ページ40文字以内。「〜だった」「〜なんだ」のようなフランクな語り口
+ 各ページの本文: やさしい日本語、1ページ100〜150文字程度。「〜だった」「〜なんだ」のようなフランクな語り口
```

Geminiにはストーリー量を増やすよう指示するが、最終的な保存上限は Zod / API で別途制御する。

### 1-2. Zodスキーマに上限を追加

**ファイル:** `src/lib/schemas.ts`

`GeneratedPageSchema` と `BookContentSchema` が生成結果の最初の入口なので、ここで保存上限と揃える。

```typescript
import {
  MAX_PAGE_NARRATION_LENGTH,
  MAX_PAGE_TEXT_LENGTH,
  MAX_TITLE_LENGTH,
} from "./validation";

export const GeneratedPageSchema = z.object({
  text: z.string().trim().min(1).max(MAX_PAGE_TEXT_LENGTH),
  narration: z.string().trim().min(1).max(MAX_PAGE_NARRATION_LENGTH),
  imagePrompt: z.string().min(1),
});

export const BookContentSchema = z.object({
  title: z.string().trim().min(1).max(MAX_TITLE_LENGTH),
  pages: z.array(GeneratedPageSchema).min(3).max(10),
});
```

### 1-3. バリデーション定数を追加

**ファイル:** `src/lib/validation.ts`

既存の `MAX_CONTENT_LENGTH` と同じ場所に追加し、生成・編集・API のすべてで使い回す。

```typescript
export const MAX_PAGE_TEXT_LENGTH = 180;
export const MAX_PAGE_NARRATION_LENGTH = 240;
export const MAX_TITLE_LENGTH = 30;
```

### 1-4. テキスト表示のフォントサイズを1段階下げる

長文化に合わせて本文の可読領域を少し増やす。

**ファイル:** `src/components/BookViewer.tsx`
- `text-lg sm:text-xl` → `text-base sm:text-lg`

**ファイル:** `src/components/PageTurnOverlay.tsx`
- `text-lg sm:text-xl` → `text-base sm:text-lg`

補足:
- これだけで無制限に長文を許可する前提にはしない
- 収まりは `MAX_PAGE_TEXT_LENGTH = 180` で担保する
- 実装中にモバイルで overflow が残る場合は、スクロール導入より先に上限の再調整を優先する

---

## Phase 2: テキスト編集機能

### 2-1. 編集用Zodスキーマを追加

**ファイル:** `src/lib/schemas.ts`

空白-only の保存を防ぐため、編集系スキーマは必ず `trim()` を通す。

```typescript
export const PageEditSchema = z.object({
  text: z.string().trim().min(1).max(MAX_PAGE_TEXT_LENGTH),
  narration: z
    .string()
    .trim()
    .min(1)
    .max(MAX_PAGE_NARRATION_LENGTH)
    .optional(),
});

export const BookTitleEditSchema = z.object({
  title: z.string().trim().min(1).max(MAX_TITLE_LENGTH),
});
```

### 2-2. ページ編集APIを新規作成

**新規ファイル:** `src/app/api/books/[bookId]/pages/[pageId]/route.ts`

- `PATCH`: ページの `text` / `narration` を更新
- `isValidId()` で `bookId`, `pageId` をバリデーション
- `page` を取得し、`bookId` との紐付けを確認
- 親 `book.status` が `completed` か `partial` の場合のみ編集を許可
- `PageEditSchema` で body をパース
- `narration` が省略された場合は `text` と同じ値を保存
- 返却値は更新後の `page` データに統一

```typescript
export async function PATCH(request, { params }) {
  // 1. bookId / pageId の ID バリデーション
  // 2. page を取得し、親 book を include
  // 3. page.bookId !== params.bookId の場合は 404
  // 4. book.status が completed / partial 以外なら 400
  // 5. request.json() を PageEditSchema で parse
  // 6. text / narration を trim した値に正規化
  // 7. narration 未指定時は narration = text
  // 8. prisma.page.update()
  // 9. success: true で更新後 page を返す
}
```

補足:
- UI はまず `text` のみ編集対象にする
- `narration` は API 上 optional にしておき、未指定時は `text` と同期する
- 将来、別UIで narration 個別編集を足しても API を作り直さずに済む

### 2-3. タイトル編集APIを既存ルートに追加

**ファイル:** `src/app/api/books/[bookId]/route.ts`

既存の `GET` / `DELETE` と並列で `PATCH` ハンドラを追加する。

```typescript
export async function PATCH(request, { params }) {
  // 1. bookId の ID バリデーション
  // 2. book 存在確認
  // 3. book.status が completed / partial 以外なら 400
  // 4. BookTitleEditSchema で body を parse
  // 5. trim 済み title で prisma.book.update()
  // 6. success: true で更新後 book を返す
}
```

### 2-4. アイコンコンポーネントを追加

**ファイル:** `src/components/Icons.tsx`

既存パターンに合わせて3つ追加する。

- `PencilIcon` — 編集開始
- `CheckIcon` — 保存
- `XMarkIcon` — キャンセル

### 2-5. CoverFaceにタイトル編集モードを追加

**ファイル:** `src/components/CoverFace.tsx`

現状のタイトル表示は静的な `h2` だけなので、タイトル編集を成立させるには `CoverFace` 側も変更が必要。

追加方針:
- 読み取り専用時は既存表示を維持
- `editable` かつ表紙表示中のみ、タイトルストリップ右上にペンシルアイコンを表示
- タイトル編集中は `input` + 保存/キャンセル + 文字数カウンターを表示
- ここでは UI のみを担当し、保存処理は `BookViewer` から props 経由で受ける

想定 props:

```typescript
interface CoverFaceProps {
  title: string;
  coverImagePath: string | null;
  editable?: boolean;
  isEditingTitle?: boolean;
  editTitleValue?: string;
  onStartTitleEdit?: () => void;
  onChangeTitle?: (value: string) => void;
  onSaveTitle?: () => void;
  onCancelTitleEdit?: () => void;
  isSaving?: boolean;
}
```

### 2-6. BookViewerに編集モードを追加（メイン変更）

**ファイル:** `src/components/BookViewer.tsx`

**Props追加:**
```typescript
interface Props {
  title: string;
  pages: PageData[];
  showShareButton?: boolean;
  bookId?: string;
  editable?: boolean; // default: false
}
```

**新規 state:**
```typescript
const [localPages, setLocalPages] = useState<PageData[]>(pages);
const [localTitle, setLocalTitle] = useState(title);
const [editingPageId, setEditingPageId] = useState<string | null>(null);
const [editText, setEditText] = useState("");
const [editingTitle, setEditingTitle] = useState(false);
const [editTitleValue, setEditTitleValue] = useState(title);
const [savingPage, setSavingPage] = useState(false);
const [savingTitle, setSavingTitle] = useState(false);
const [errorMessage, setErrorMessage] = useState<string | null>(null);
```

**同期処理:**
```typescript
useEffect(() => setLocalPages(pages), [pages]);
useEffect(() => setLocalTitle(title), [title]);
useEffect(() => setEditTitleValue(title), [title]);
```

**ページ本文の UI 方針:**

| 状態 | 表示 |
|------|------|
| `editable && editingPageId === page.id` | `<textarea>` + 保存/キャンセルボタン + 文字数カウンター |
| `editable && editingPageId !== page.id` | テキスト + 右上にペンシルアイコン |
| `!editable` | 既存の読み取り専用表示 |

**タイトルの UI 方針:**

| 状態 | 表示 |
|------|------|
| `editable && isOnCover && !editingTitle` | `CoverFace` 内のタイトル + ペンシルアイコン |
| `editable && isOnCover && editingTitle` | `CoverFace` 内で input + 保存/キャンセル |
| `!editable` | 既存の読み取り専用表示 |

**保存フロー（ページ本文）:**
```
textarea入力
→ 保存クリック
→ PATCH /api/books/{bookId}/pages/{pageId} with { text }
→ 成功: localPages の該当 page を更新し、editingPageId を null に戻す
→ 失敗: errorMessage を表示し、編集モードは維持
```

**保存フロー（タイトル）:**
```
input入力
→ 保存クリック
→ PATCH /api/books/{bookId} with { title }
→ 成功: localTitle を更新し、editingTitle を false に戻す
→ 失敗: errorMessage を表示し、編集モードは維持
```

**その他の考慮事項:**
- 編集中または保存中はページめくり操作を無効化する
- `goToPage` だけでなく `goNext`, `goPrev`, スワイプ操作も同条件で止める
- 描画は `localPages` / `localTitle` を使い、`PageTurnOverlay` にも `localPages` / `localTitle` を渡す
- `NarrationPlayer` は `localPages` 由来の narration を使う
- エラー表示は `BookViewer` 下部に1箇所だけ置き、ページ編集・タイトル編集で共有する
- ページ本文編集 UI はまず単一 textarea に限定し、narration の個別編集 UI は今回入れない

### 2-7. BookViewerにeditableを渡す

**ファイル:** `src/app/book/[bookId]/page.tsx`

```tsx
<BookViewer
  title={book.title}
  pages={pages}
  showShareButton={true}
  bookId={book.id}
  editable={true}
/>
```

共有ページ (`/share/[uuid]`) やシェルフページには渡さないため、既存どおり読み取り専用のままになる。

---

## Phase 3: テストと検証

### 3-1. 既存スキーマ / プロンプトテストを更新

**ファイル:**
- `src/__tests__/book-content-schema.test.ts`
- `src/__tests__/prompts.test.ts`

追加内容:
- `GeneratedPageSchema` / `BookContentSchema` が新しい max 長を受け入れること
- max 長超過を reject すること
- `trim()` により空白-only title / text を reject すること
- プロンプト文言が `40文字以内` ではなく `100〜150文字程度` になっていること

### 3-2. タイトル編集APIのテストを追加

**ファイル:** `src/__tests__/book-route.test.ts`

追加内容:
- `PATCH` が正常にタイトル更新できること
- 無効 ID を 400 にすること
- `failed` / `generating` の本を更新不可にすること
- 空白-only title を 400 にすること

### 3-3. ページ編集APIのテストを新規追加

**新規ファイル:** `src/__tests__/book-page-edit-route.test.ts`

追加内容:
- 正常に `text` を更新できること
- `narration` 未指定時に `text` と同値で保存されること
- `pageId` が別 book に属している場合は 404 になること
- `completed` / `partial` 以外の book は更新不可であること
- 空白-only text と max 超過を reject すること

### 3-4. BookViewer / CoverFace のコンポーネントテストを追加

**新規または変更候補ファイル:**
- `src/__tests__/book-viewer-editing.test.tsx`
- 必要に応じて `src/__tests__/page-turn-overlay.test.ts`

追加内容:
- `editable={true}` のときだけ編集ボタンが出ること
- タイトル編集モードと本文編集モードを切り替えられること
- 編集中はナビゲーション操作が無効化されること
- 保存成功時にローカル表示が更新されること

---

## 変更対象ファイル一覧

| ファイル | 変更種別 | 内容 |
|---------|---------|------|
| `src/lib/prompts.ts` | 変更 | Gemini への本文長指示を 40 → 100〜150 に変更 |
| `src/lib/schemas.ts` | 変更 | max 長追加、trim 対応、編集用スキーマ追加 |
| `src/lib/validation.ts` | 変更 | ページ本文・ナレーション・タイトル用の上限定数追加 |
| `src/components/BookViewer.tsx` | 変更 | 本文編集 UI、保存フロー、エラー表示、ローカル state 管理 |
| `src/components/PageTurnOverlay.tsx` | 変更 | 本文フォントサイズ調整、`localTitle` / `localPages` 前提に追従 |
| `src/components/CoverFace.tsx` | 変更 | タイトル編集 UI を追加 |
| `src/components/Icons.tsx` | 変更 | Pencil / Check / XMark アイコン追加 |
| `src/app/api/books/[bookId]/route.ts` | 変更 | タイトル編集用 `PATCH` ハンドラ追加 |
| `src/app/api/books/[bookId]/pages/[pageId]/route.ts` | 新規作成 | ページ本文編集 API |
| `src/app/book/[bookId]/page.tsx` | 変更 | `editable` prop を接続 |
| `src/__tests__/book-content-schema.test.ts` | 変更 | 新 max 長と trim バリデーションのテスト追加 |
| `src/__tests__/prompts.test.ts` | 変更 | 生成プロンプト文言変更のテスト追加 |
| `src/__tests__/book-route.test.ts` | 変更 | タイトル `PATCH` のテスト追加 |
| `src/__tests__/book-page-edit-route.test.ts` | 新規作成 | ページ編集 API のテスト追加 |
| `src/__tests__/book-viewer-editing.test.tsx` | 新規作成 | 編集 UI の表示と操作のテスト追加 |

---

## 実装順序

1. **Phase 1-1 ~ 1-3**: プロンプト・定数・スキーマを揃える
2. **Phase 3-1**: スキーマ / プロンプトの自動テストを先に更新
3. **Phase 2-2, 2-3**: タイトル / 本文の編集 API を追加
4. **Phase 3-2, 3-3**: API テストを追加
5. **Phase 2-4, 2-5, 2-6**: アイコン、CoverFace、BookViewer の編集 UI を実装
6. **Phase 3-4**: コンポーネントテストを追加
7. **Phase 2-7**: book 詳細ページに `editable` を接続
8. **最終確認**: build と手動確認

---

## 検証方法

1. `npx vitest run src/__tests__/book-content-schema.test.ts src/__tests__/prompts.test.ts src/__tests__/book-route.test.ts src/__tests__/book-page-edit-route.test.ts src/__tests__/book-viewer-editing.test.tsx`
2. `npm run build`
3. `npm run dev`
4. 既存の絵本詳細ページで、表紙にタイトル編集ボタン、本文ページに本文編集ボタンが表示されることを確認
5. タイトル編集 → 保存 → リロード後も反映されることを確認
6. 本文編集 → 保存 → リロード後も反映されることを確認
7. 空白-only のタイトル / 本文が保存できないことを確認
8. 最大文字数付近の本文を保存しても、モバイル / デスクトップでレイアウトが破綻しないことを確認
9. 共有ページ (`/share/[uuid]`) で編集 UI が表示されないことを確認
10. 新規絵本を生成し、以前より長い本文が返ることを確認
