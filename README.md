# omoide-ehon

`omoide-ehon` is a Next.js application that turns an interview into a generated picture book. The app uses Gemini for content generation and Stripe for checkout.

## Setup

1. Copy `.env.example` to `.env.local`.
2. Fill in the required Gemini, Stripe, and legal disclosure values.
3. Install dependencies:

```bash
npm install
```

## Development

Start the dev server:

```bash
npm run dev
```

Open `http://localhost:3000`.

## Stripe Local Testing

The full Stripe CLI setup and manual verification flow is documented in [docs/stripe-local-testing.md](./docs/stripe-local-testing.md).

## Verification Commands

Run focused tests:

```bash
node node_modules/vitest/vitest.mjs run src/__tests__/checkout.test.ts src/__tests__/appConfig.test.ts
```

Run a production build sanity check:

```bash
npm run build
```
