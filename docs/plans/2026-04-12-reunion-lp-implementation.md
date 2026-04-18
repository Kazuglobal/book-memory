# Reunion LP Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Rebuild the home page as a Hands-style reunion organizer landing page with selective page-turn animations and a primary CTA to create a free shelf.

**Architecture:** Replace the current top page with a section-driven marketing layout, add a lightweight reusable animated book mock component, and widen the global shell so the landing page can breathe like the reference LP. Keep the implementation inside the existing Next.js App Router app and reuse current shelf routes for the CTA destination.

**Tech Stack:** Next.js App Router, React 18, TypeScript, Tailwind CSS, Vitest

---

### Task 1: Add regression coverage for the new landing page content

**Files:**
- Create: `src/__tests__/home-page.test.tsx`
- Modify: `src/app/page.tsx`

**Step 1: Write the failing test**

Add tests that render the home page and assert the new organizer-first copy and CTAs exist:

- heading includes `同窓会が、近況報告だけで終わらなくなる。`
- primary CTA appears as `無料で本棚を作る`
- supporting copy includes `会う前から、みんなの人生を読める`
- secondary organizer/participant guidance is present

**Step 2: Run test to verify it fails**

Run: `npx vitest run src/__tests__/home-page.test.tsx`
Expected: FAIL because the current home page still renders the old copy.

**Step 3: Write minimal implementation**

Update `src/app/page.tsx` until the new copy and CTA structure exist.

**Step 4: Run test to verify it passes**

Run: `npx vitest run src/__tests__/home-page.test.tsx`
Expected: PASS

**Step 5: Commit**

```bash
git add src/__tests__/home-page.test.tsx src/app/page.tsx
git commit -m "feat: add reunion organizer lp copy"
```

### Task 2: Add a reusable page-turn book mock component

**Files:**
- Create: `src/components/PageTurnBook.tsx`
- Modify: `src/app/globals.css`
- Test: `src/__tests__/home-page.test.tsx`

**Step 1: Write the failing test**

Extend the landing page test to assert that at least one animated book mock is rendered with a stable label or test id such as `data-testid="page-turn-book-hero"`.

**Step 2: Run test to verify it fails**

Run: `npx vitest run src/__tests__/home-page.test.tsx`
Expected: FAIL because no such component exists yet.

**Step 3: Write minimal implementation**

Create `PageTurnBook.tsx` with:

- prop for variant or size
- semantic wrapper
- minimal DOM needed for layered pages
- CSS hooks for page-turn animation

Add matching styles in `src/app/globals.css`.

**Step 4: Run test to verify it passes**

Run: `npx vitest run src/__tests__/home-page.test.tsx`
Expected: PASS

**Step 5: Commit**

```bash
git add src/components/PageTurnBook.tsx src/app/globals.css src/__tests__/home-page.test.tsx src/app/page.tsx
git commit -m "feat: add page turn book component"
```

### Task 3: Rebuild the home page sections to match the reference structure

**Files:**
- Modify: `src/app/page.tsx`
- Modify: `src/app/globals.css`

**Step 1: Write the failing test**

Add assertions for the reference-inspired sections:

- easy onboarding section
- three benefits section
- practical use flow section
- organizer / participant dual guidance section
- final CTA section

**Step 2: Run test to verify it fails**

Run: `npx vitest run src/__tests__/home-page.test.tsx`
Expected: FAIL because not all sections exist yet.

**Step 3: Write minimal implementation**

Refactor `src/app/page.tsx` into section data plus reusable section blocks:

- hero
- quick steps
- numbered benefits
- practical flow
- dual guidance
- final CTA

Use the new book mock only in the hero, middle practical block, and final CTA area.

**Step 4: Run test to verify it passes**

Run: `npx vitest run src/__tests__/home-page.test.tsx`
Expected: PASS

**Step 5: Commit**

```bash
git add src/app/page.tsx src/app/globals.css src/__tests__/home-page.test.tsx
git commit -m "feat: rebuild home page with reunion lp structure"
```

### Task 4: Widen the global shell for marketing-page presentation

**Files:**
- Modify: `src/app/layout.tsx`
- Test: `src/__tests__/home-page.test.tsx`

**Step 1: Write the failing test**

Add a test that checks for the new navigation labels or a layout marker that reflects the LP-wide shell, such as a home nav CTA to create a shelf.

**Step 2: Run test to verify it fails**

Run: `npx vitest run src/__tests__/home-page.test.tsx`
Expected: FAIL if the layout shell still reflects the narrow app-centric presentation.

**Step 3: Write minimal implementation**

Adjust `src/app/layout.tsx`:

- widen the main container
- keep sticky header behavior
- align nav copy with the new organizer-first landing page

**Step 4: Run test to verify it passes**

Run: `npx vitest run src/__tests__/home-page.test.tsx`
Expected: PASS

**Step 5: Commit**

```bash
git add src/app/layout.tsx src/__tests__/home-page.test.tsx
git commit -m "feat: tune app shell for landing page"
```

### Task 5: Run focused and full verification

**Files:**
- Modify: none unless fixes are needed

**Step 1: Run focused landing page tests**

Run: `npx vitest run src/__tests__/home-page.test.tsx`
Expected: PASS

**Step 2: Run broader automated coverage**

Run: `npx vitest run`
Expected: PASS

**Step 3: Run production build**

Run: `npm run build`
Expected: PASS

**Step 4: Commit**

```bash
git add src/app/page.tsx src/app/layout.tsx src/app/globals.css src/components/PageTurnBook.tsx src/__tests__/home-page.test.tsx docs/plans/2026-04-12-reunion-lp-design.md docs/plans/2026-04-12-reunion-lp-implementation.md
git commit -m "feat: launch reunion organizer landing page"
```
