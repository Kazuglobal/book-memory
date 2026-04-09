# Stripe Launch Readiness Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Complete the remaining Stripe launch-prep work for `omoide-ehon` by externalizing legal disclosure data, documenting local Stripe CLI verification, and tightening checkout/webhook verification.

**Architecture:** Keep the existing checkout, success polling, and Stripe webhook flow intact. Add a small server-only config layer for legal and Stripe-required settings, surface missing configuration clearly, and document the exact local and pre-production verification flow so the setup is repeatable.

**Tech Stack:** Next.js App Router, TypeScript, Stripe SDK, Vitest, Prisma, Tailwind CSS

---

### Task 1: Add server-only app configuration for legal and Stripe settings

**Files:**
- Create: `src/lib/appConfig.ts`
- Modify: `src/lib/stripe.ts`
- Test: `src/__tests__/appConfig.test.ts`

**Step 1: Write the failing test**

Create `src/__tests__/appConfig.test.ts` covering:
- legal values are read from environment variables
- missing required legal values are reported clearly
- missing Stripe webhook secret or price IDs are reported clearly when accessed through config helpers

**Step 2: Run test to verify it fails**

Run: `npx vitest run src/__tests__/appConfig.test.ts`
Expected: FAIL because `src/lib/appConfig.ts` does not exist yet.

**Step 3: Write minimal implementation**

Create `src/lib/appConfig.ts` with:
- `import "server-only"` at the top of the module
- fixed legal env names:
  - `LEGAL_SELLER_NAME`
  - `LEGAL_OPERATOR_NAME`
  - `LEGAL_ADDRESS`
  - `LEGAL_CONTACT_EMAIL`
  - optional `LEGAL_ADDRESS_NOTE`
  - optional `LEGAL_PHONE_NOTE`
- server-only helper(s) to read legal disclosure values from env
- helper(s) to validate required Stripe env keys used by the app
- clear error messages that identify the missing variable by name

Update `src/lib/stripe.ts` to consume validated env access rather than raw `process.env.X!`.
Do not keep `new Stripe(...)` at module scope. Replace it with a lazy getter or factory that reads the validated secret key at call time so imports do not fail before config validation runs.

**Step 4: Run tests to verify they pass**

Run: `npx vitest run src/__tests__/appConfig.test.ts src/__tests__/checkout.test.ts`
Expected: PASS

**Step 5: Commit**

```bash
git add src/lib/appConfig.ts src/lib/stripe.ts src/__tests__/appConfig.test.ts
git commit -m "feat: validate app and stripe configuration"
```

### Task 2: Externalize the legal disclosure page content

**Files:**
- Modify: `src/app/legal/page.tsx`
- Test: `src/__tests__/appConfig.test.ts`

**Step 1: Write the failing test**

Extend `src/__tests__/appConfig.test.ts` or add a focused test to assert:
- legal page data source includes seller name, operator name, address, and contact email
- optional notes such as "請求があれば開示" can be represented without hardcoding placeholders in the page component

**Step 2: Run test to verify it fails**

Run: `npx vitest run src/__tests__/appConfig.test.ts`
Expected: FAIL because the legal page still relies on hardcoded placeholder copy.

**Step 3: Write minimal implementation**

Update `src/app/legal/page.tsx` to:
- import the legal disclosure config from `src/lib/appConfig.ts`
- render configured values instead of placeholder text
- keep the existing pricing, payment method, delivery timing, and refund policy unchanged unless needed for consistency

**Step 4: Run tests to verify it passes**

Run: `npx vitest run src/__tests__/appConfig.test.ts`
Expected: PASS

**Step 5: Commit**

```bash
git add src/app/legal/page.tsx src/__tests__/appConfig.test.ts
git commit -m "feat: externalize legal disclosure content"
```

### Task 3: Tighten checkout and webhook configuration failure behavior

**Files:**
- Modify: `src/app/api/checkout/route.ts`
- Modify: `src/app/api/checkout/verify/route.ts`
- Modify: `src/app/api/webhooks/stripe/route.ts`
- Test: `src/__tests__/checkout.test.ts`

**Step 1: Write the failing test**

Add tests for:
- checkout-related helpers failing clearly when a plan is valid but its Stripe price ID is missing
- webhook-related config access failing clearly when `STRIPE_WEBHOOK_SECRET` is missing

Keep tests at the helper/config layer if route-level tests would add unnecessary harness complexity.

**Step 2: Run test to verify it fails**

Run: `npx vitest run src/__tests__/checkout.test.ts src/__tests__/appConfig.test.ts`
Expected: FAIL because missing-config behavior is not asserted or implemented cleanly yet.

**Step 3: Write minimal implementation**

Update the checkout and webhook code to:
- use the validated config helper(s)
- return actionable error responses where reasonable
- avoid ambiguous non-null assertions for required Stripe env variables

Do not redesign the existing payment lifecycle or success polling flow.

**Step 4: Run tests to verify it passes**

Run: `npx vitest run src/__tests__/checkout.test.ts src/__tests__/appConfig.test.ts`
Expected: PASS

**Step 5: Commit**

```bash
git add src/app/api/checkout/route.ts src/app/api/checkout/verify/route.ts src/app/api/webhooks/stripe/route.ts src/__tests__/checkout.test.ts src/__tests__/appConfig.test.ts
git commit -m "feat: harden stripe config failures"
```

### Task 4: Add environment template and setup documentation

**Files:**
- Create: `.env.example`
- Modify: `README.md`
- Optional Create: `docs/stripe-local-testing.md`

**Step 1: Write the failing check**

Define the expected documentation coverage before editing:
- all required env vars are listed
- WSL2 Stripe CLI install commands are included
- `stripe login` and `stripe listen --forward-to localhost:3000/api/webhooks/stripe` are documented
- `STRIPE_WEBHOOK_SECRET` setup is explained
- local manual checkout test steps and test cards are listed
- pre-production checklist items are listed

**Step 2: Verify current docs are insufficient**

Run:
```bash
Get-Content README.md
```
Expected: current README is generic Next.js boilerplate and does not cover Stripe setup.

**Step 3: Write minimal implementation**

Add `.env.example` with placeholders for:
- Stripe keys and price IDs
- webhook secret
- `NEXT_PUBLIC_BASE_URL`
- legal disclosure values using the exact keys from Task 1:
  - `LEGAL_SELLER_NAME`
  - `LEGAL_OPERATOR_NAME`
  - `LEGAL_ADDRESS`
  - `LEGAL_CONTACT_EMAIL`
  - `LEGAL_ADDRESS_NOTE`
  - `LEGAL_PHONE_NOTE`

Update `README.md` or create `docs/stripe-local-testing.md` with:
- WSL2/Ubuntu Stripe CLI install steps
- login and webhook listen steps
- dev server startup command
- manual browser verification flow from landing page to Stripe Checkout
- Stripe test card numbers and expected outcomes
- webhook terminal log example
- production cutover checklist

**Step 4: Verify docs and template**

Run:
```bash
Get-Content .env.example
Get-Content README.md
```

If a dedicated doc is added, also run:
```bash
Get-Content docs/stripe-local-testing.md
```

Expected: all required values and steps are present and readable.

**Step 5: Commit**

```bash
git add .env.example README.md docs/stripe-local-testing.md
git commit -m "docs: add stripe local testing and env setup guide"
```

### Task 5: Run focused verification

**Files:**
- No code changes required unless failures are found

**Step 1: Run unit tests**

Run:
```bash
npx vitest run src/__tests__/checkout.test.ts src/__tests__/appConfig.test.ts
```
Expected: PASS

**Step 2: Run app-level sanity check**

Run:
```bash
npm run build
```
Expected: successful production build with no missing-config compile issues in the default checked-in setup.

**Step 3: Manual verification checklist**

Using the documented local environment:
- start `stripe listen --forward-to localhost:3000/api/webhooks/stripe`
- start the dev server with `npm run dev`
- verify landing page copy appears
- answer at least 3 interview questions
- confirm the stop-confirmation dialog appears
- select a style and confirm the plan selection page shows the recommendation badge
- choose a plan and email, then confirm redirect to Stripe Checkout
- pay with `4242 4242 4242 4242`
- confirm success page transitions to generation flow
- confirm Stripe listener logs `checkout.session.completed` and a `200` webhook POST

**Step 4: Record any follow-up issues**

If anything fails, capture:
- exact failing step
- route or config involved
- whether failure is local setup, app bug, or external dependency

**Step 5: Commit if verification exposed small fixes**

```bash
git add <relevant files>
git commit -m "fix: address stripe verification issues"
```

## Notes
- Keep the existing payment lifecycle intact: checkout creates a pending payment, the webhook marks it paid and starts generation, and the success page polls verification until a `bookId` is available.
- Do not hardcode real legal identity/contact details into the repository.
- Do not automate `stripe login`; document it as a manual prerequisite.
