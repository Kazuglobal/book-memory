# Reunion Hero Match Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Reconstruct the landing-page hero to visually match the provided reference using only HTML/CSS and existing local assets across desktop, tablet, and mobile breakpoints.

**Architecture:** Keep the current hero copy structure in `src/app/page.tsx`, replace the right-side hero image fallback with a DOM-driven illustration component in `src/components/lp/HeroVisual.tsx`, and reshape the hero layout/styles in `src/app/globals.css`. Add regression coverage that asserts the DOM-based hero elements exist so the page cannot silently fall back to the static hero image again.

**Tech Stack:** Next.js App Router, React 18, TypeScript, Tailwind CSS, Vitest

---

### Task 1: Add failing regression coverage for the DOM-based hero

**Files:**
- Modify: `src/__tests__/home-page.test.ts`

**Step 1: Write the failing test**

Add assertions that the home page markup includes:

- a DOM-based hero visual root such as `data-testid="hero-visual-scene"`
- shelf books and the open-book assembly
- the round question badge copy without the old static-image marker

**Step 2: Run test to verify it fails**

Run: `npx vitest run src/__tests__/home-page.test.ts`
Expected: FAIL because the current page still renders `lp-hero__cover-image`.

**Step 3: Write minimal implementation**

Update the hero implementation until the new DOM markers are present and the static image marker is gone.

**Step 4: Run test to verify it passes**

Run: `npx vitest run src/__tests__/home-page.test.ts`
Expected: PASS

### Task 2: Replace the hero visual image with HTML/CSS composition

**Files:**
- Modify: `src/components/lp/HeroVisual.tsx`
- Modify: `src/app/globals.css`

**Step 1: Write the failing test**

Extend the home-page test to assert multiple shelf book labels or semantic markers are present in the DOM.

**Step 2: Run test to verify it fails**

Run: `npx vitest run src/__tests__/home-page.test.ts`
Expected: FAIL because the current component does not emit the expected scene structure.

**Step 3: Write minimal implementation**

Build:

- shelf frame
- four upright books
- left-side closed booklet
- open spread book
- round question badge
- decorative leaf/shadow layers

Use existing local page images for the artwork panels.

**Step 4: Run test to verify it passes**

Run: `npx vitest run src/__tests__/home-page.test.ts`
Expected: PASS

### Task 3: Tune responsive hero layout to match the reference proportions

**Files:**
- Modify: `src/app/globals.css`
- Modify: `src/app/page.tsx`

**Step 1: Write the failing test**

Add assertions for the persisted CTA and feature-card copy while the new hero structure is in place.

**Step 2: Run test to verify it fails**

Run: `npx vitest run src/__tests__/home-page.test.ts`
Expected: FAIL if structural changes accidentally drop any required copy.

**Step 3: Write minimal implementation**

Adjust:

- hero grid ratios
- desktop spacing
- tablet stacking
- mobile order and sizing
- CTA and highlight card dimensions

**Step 4: Run test to verify it passes**

Run: `npx vitest run src/__tests__/home-page.test.ts`
Expected: PASS

### Task 4: Verify the hero change

**Files:**
- Modify: none unless fixes are needed

**Step 1: Run focused test**

Run: `npx vitest run src/__tests__/home-page.test.ts`
Expected: PASS

**Step 2: Run production build**

Run: `npm run build`
Expected: PASS
