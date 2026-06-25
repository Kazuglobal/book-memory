# Reunion LP Match Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Rework the landing page layout and styling so the full page matches the provided screenshot more closely on desktop and collapses into the screenshot-style stacked mobile layout.

**Architecture:** Keep the current App Router page and most content arrays in `src/app/page.tsx`, but restructure section DOM where the screenshot requires tighter card composition. Concentrate styling work in `src/app/globals.css`, keep the DOM-based hero visual in `src/components/lp/HeroVisual.tsx`, and add regression assertions in `src/__tests__/home-page.test.ts` so the new sections and labels remain present.

**Tech Stack:** Next.js App Router, React 18, TypeScript, Tailwind CSS, Vitest

---

### Task 1: Add failing regression coverage for the screenshot-matched LP sections

**Files:**
- Modify: `src/__tests__/home-page.test.ts`

**Step 1: Write the failing test**

Add assertions for:

- `絵本のスタイル`
- `利用イメージ`
- `水彩画`
- `絵本風`
- `昭和レトロ`
- `本棚作成は無料`
- `ライト`
- `スタンダード`
- `プレミアム`

**Step 2: Run test to verify it fails**

Run: `npx vitest run src/__tests__/home-page.test.ts`
Expected: FAIL if any screenshot-aligned section labels are still missing.

**Step 3: Write minimal implementation**

Update page markup until the missing section labels and pricing labels exist.

**Step 4: Run test to verify it passes**

Run: `npx vitest run src/__tests__/home-page.test.ts`
Expected: PASS

### Task 2: Recompose the screenshot-matched page sections

**Files:**
- Modify: `src/app/page.tsx`

**Step 1: Write the failing test**

Extend assertions for the section-level copy that will be used in the reworked cards:

- `幹事がやることは、たった3つ。`
- `同窓会の再会が、もっと深くなる3つの理由`
- `絵本のスタイル`
- `利用イメージ`

**Step 2: Run test to verify it fails**

Run: `npx vitest run src/__tests__/home-page.test.ts`
Expected: FAIL because the page still uses the previous section wording and card composition.

**Step 3: Write minimal implementation**

Refactor `src/app/page.tsx`:

- tighten section headings
- add style showcase cards
- add screenshot-style usage cards
- reshape pricing data and CTA order

**Step 4: Run test to verify it passes**

Run: `npx vitest run src/__tests__/home-page.test.ts`
Expected: PASS

### Task 3: Restyle the LP to match screenshot density across breakpoints

**Files:**
- Modify: `src/app/globals.css`
- Modify: `src/components/lp/HeroVisual.tsx`

**Step 1: Write the failing test**

Reuse the existing home-page regression test as the guardrail and verify it still fails only for missing content before styling changes.

**Step 2: Run test to verify it fails**

Run: `npx vitest run src/__tests__/home-page.test.ts`
Expected: FAIL only if the section restructure is incomplete.

**Step 3: Write minimal implementation**

Update CSS to:

- tighten section spacing
- convert cards to screenshot-like proportions
- refine typography scale
- reshape pricing strip
- improve mobile stacking

Only tweak `HeroVisual.tsx` if needed to better fit the new section width and hero proportions.

**Step 4: Run test to verify it passes**

Run: `npx vitest run src/__tests__/home-page.test.ts`
Expected: PASS

### Task 4: Verify the landing page changes

**Files:**
- Modify: none unless fixes are needed

**Step 1: Run focused regression**

Run: `npx vitest run src/__tests__/home-page.test.ts`
Expected: PASS

**Step 2: Run production build**

Run: `node node_modules/next/dist/bin/next build`
Expected: PASS
