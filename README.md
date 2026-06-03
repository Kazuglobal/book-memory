# omoide-ehon

`omoide-ehon` is a Next.js application that turns an interview into a generated picture book. The app uses Gemini for content generation and Stripe for checkout.

## Access Model

- Interview continuation is private to the browser that created the interview. The app stores an owner cookie per interview and per generated book.
- Direct `/book/{bookId}` access is owner-only. Public reading should use `/share/{uuid}` links.
- Public shelf pages only show books that currently have a live public share link.
- If `BOOK_OWNER_SECRET` or `INTERVIEW_OWNER_SECRET` changes, previously issued owner cookies stop working.
- Known gap: page image assets are not yet revocation-aware. Text reads honor share `isPublic`/expiry, but a holder of an image URL can keep fetching it after a share goes private or expires. Tracked as `SEC-007` in [docs/security/finding-discovery-report.md](./docs/security/finding-discovery-report.md).

## Book Asset Storage

- Book page images now persist a canonical `imageStorageKey` instead of relying on raw public URLs.
- New reads resolve image URLs from the storage driver and still fall back to legacy `imagePath` values for older records.
- `BOOK_STORAGE_DRIVER` currently supports only `local`, which stores assets under `public/books/...`.
- Unsupported `BOOK_STORAGE_DRIVER` values fail fast so misconfigured deployments do not silently ship with broken image paths.

## Setup

1. Copy `.env.example` to `.env.local`.
2. Fill in the required Gemini, Stripe, storage driver, ownership, site URL, and legal disclosure values.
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
node node_modules/vitest/vitest.mjs run src/__tests__/interview-route.test.ts src/__tests__/shelf-api.test.ts
```

Run a production build sanity check:

```bash
npm run build
```
