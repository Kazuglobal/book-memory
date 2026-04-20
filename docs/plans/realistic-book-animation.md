# Plan: BookViewer のページめくり / 表紙アニメーションをリアルにする

## Context

現在の BookViewer は `rotateY` + `opacity` の単純な CSS 3D アニメーション（600ms）でページをめくる。動作はするが、ページがただ回転して消える・現れるだけで物理的な質感がない。ユーザーはこれを、本のページをめくるような・表紙を開くような「リアル」な体験に引き上げたい。

## Approach: オーバーレイ分離パターン

新コンテンツを即座に下に描画し、その上にアニメーション用のオーバーレイ要素を重ね、旧ページが物理的にめくれていく演出を行う。LP の `PageTurnBook.tsx` が `lp-book__turning-page` で同じパターンを使っており、プロジェクト内で実証済み。新ライブラリは不要（CSS 3D transforms のみ）。

## Files to Modify/Create

| File | Action | Lines |
|------|--------|-------|
| `src/app/globals.css` (L188-206) | **MODIFY** — 旧 `page-flip-*` 削除、新 overlay CSS 追加 | +90 / -18 |
| `src/components/PageTurnOverlay.tsx` | **CREATE** — アニメーション overlay 専用コンポーネント | ~65 |
| `src/components/BookViewer.tsx` | **MODIFY** — state 刷新、overlay 統合 | +25 net |
| `src/__tests__/book-viewer-layout.test.ts` | **VERIFY** — 既存テスト文字列に触れない | 0 |

## Step 1: CSS 追加 (globals.css)

### 1a. 旧アニメーション削除 (L188-206)
`.page-flip-enter`, `.page-flip-exit`, `@keyframes flipIn`, `@keyframes flipOut` を削除。

### 1b. Overlay base styles
```css
.page-turn-overlay {
  position: absolute;
  top: 0; bottom: 0;
  z-index: 10;
  transform-style: preserve-3d;
  backface-visibility: hidden;
  pointer-events: none;
  background: linear-gradient(180deg, #fffdfa, #f5efe4);
}
```

### 1c. 3 種類のアニメーション variant

**Forward** (右ページが左へめくれる):
- `right: 0; width: 50%` (mobile: 100%)
- `transform-origin: left center`
- `animation: pageTurnForward 700ms cubic-bezier(0.4, 0, 0.2, 1) forwards`

**Backward** (左ページが右へめくれる):
- `left: 0; width: 50%` (mobile: 100%)
- `transform-origin: right center`
- `animation: pageTurnBackward 700ms cubic-bezier(0.4, 0, 0.2, 1) forwards`

**Cover-open** (表紙が開く):
- `left: 0; width: 100%`
- `transform-origin: left center`
- `animation: coverOpen 800ms cubic-bezier(0.4, 0, 0.2, 1) forwards`
- background は `.picture-book-cover` と同じ革調グラデーション

### 1d. Keyframes
```
pageTurnForward:   0% rotateY(0)        -> 100% rotateY(-180deg)
pageTurnBackward:  0% rotateY(-180deg)   -> 100% rotateY(0)
coverOpen:         0% rotateY(0) opacity:1 -> 70% rotateY(-100deg) -> 100% rotateY(-110deg) opacity:0
```

### 1e. ::before (curl highlight)
めくれ面を横断する白い光のグラデーション。`translateX` アニメーションで走査。

### 1f. ::after (cast shadow)
めくれるページが下のページに落とす影。フェードイン/フェードアウト。影は overlay 内に収めて overflow clip で切れないようにする。

### 1g. Page edge (本の厚み)
`.picture-book-shell::after` にページ端のストライプ（1px の `#f5efe3` + `rgba(154,108,74,0.15)` の繰り返し、右端 6px 幅）。`opacity: var(--page-edge-opacity, 0)` で React 側から cover/pages 切り替え。

### 1h. prefers-reduced-motion
```css
@media (prefers-reduced-motion: reduce) {
  .page-turn-overlay, .page-turn-overlay::before, .page-turn-overlay::after {
    animation: none !important;
    opacity: 0 !important;
  }
}
```

## Step 2: PageTurnOverlay.tsx (新規 ~65行)

```typescript
interface PageTurnOverlayProps {
  kind: "forward" | "backward" | "cover-open";
  isMobile: boolean;
  onComplete: () => void;
}
```

- `onAnimationEnd={onComplete}` で animation 終了時に turnState をリセット
- `prefers-reduced-motion` の安全弁: `useEffect` で `matchMedia('(prefers-reduced-motion: reduce)')` をチェックし、true なら即座に `onComplete()` を呼ぶ（`onAnimationEnd` が発火しないブラウザ対策）
- className は `page-turn-overlay page-turn-overlay--${kind}` + mobile なら `page-turn-overlay--mobile`

## Step 3: BookViewer.tsx state 刷新

### 3a. 新 state
```typescript
type TurnState = {
  kind: "forward" | "backward" | "cover-open";
  fromPage: number;
} | null;

const [turnState, setTurnState] = useState<TurnState>(null);
```

`animating`, `animDir` は削除。

### 3b. goToPage ロジック
```typescript
const goToPage = useCallback((newPage: number) => {
  if (turnState) return;
  const kind = currentPage === -1
    ? "cover-open"
    : newPage > currentPage ? "forward" : "backward";
  setTurnState({ kind, fromPage: currentPage });
  setCurrentPage(newPage);  // 即座に新コンテンツ描画（overlay の下）
}, [turnState, currentPage]);

const handleTurnComplete = useCallback(() => setTurnState(null), []);
```

setTimeout は完全に除去。

### 3c. animation wrapper div (L96-103)
`page-flip-enter` / `page-flip-exit` の条件分岐を除去。単純に `min-h-[420px] sm:min-h-[560px]` のみ。

### 3d. overlay mount
`.picture-book-shell` 内、コンテンツ wrapper の後に:
```tsx
{turnState && (
  <PageTurnOverlay kind={turnState.kind} isMobile={isMobile} onComplete={handleTurnComplete} />
)}
```

### 3e. page edge
`.picture-book-shell` の div に inline style:
```tsx
style={{ '--page-edge-opacity': isOnCover ? '0' : '1' } as React.CSSProperties}
```

### 3f. button disabled guard
`animating` -> `turnState !== null` に置換。

## Step 4: テスト確認

**変更してはいけない文字列** (book-viewer-layout.test.ts):
- `'picture-book-spread ${isMobile ? "picture-book-spread--mobile" : ""} min-h-[420px] sm:min-h-[560px]'`
- `'className="picture-book-sheet__body flex h-full flex-col"'`
- `'className="mt-auto pt-5 text-xs font-bold tracking-[0.25em] text-charcoal-light/70"'`

これらのクラス名文字列は一切変更しない。

## Step 5: 手動 QA

- [ ] 表紙 -> 最初のページ (cover-open animation)
- [ ] 前進ページめくり (desktop 2-page, mobile 1-page)
- [ ] 後退ページめくり
- [ ] 最初のページ -> 表紙に戻る (backward)
- [ ] タッチスワイプ（左右両方向）
- [ ] prefers-reduced-motion 有効時（即時切り替え、stuck しない）
- [ ] 連打（turnState guard で二重発火しない）
- [ ] 共有ページ `/share/[uuid]` でも動作する
