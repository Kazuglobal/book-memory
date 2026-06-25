# omoide-ehon

`omoide-ehon` is a Next.js application that turns an interview into a generated picture book. The app uses Gemini for content generation and Stripe for checkout.

## Access Model

- Interview continuation is private to the browser that created the interview. The app stores an owner cookie per interview and per generated book.
- Direct `/book/{bookId}` access is owner-only. Public reading should use `/share/{uuid}` links.
- Public shelf pages only show books that currently have a live public share link.
- If `BOOK_OWNER_SECRET` or `INTERVIEW_OWNER_SECRET` changes, previously issued owner cookies stop working.
- Page images are revocation-aware (`SEC-007` fixed): storage-backed images are only served through `GET /api/books/{bookId}/pages/{pageId}/image`, which allows the book owner (cookie) or anyone while the book has a live public share link, and returns 404 once every share link is private or expired. Records that still carry only a legacy `imagePath` (pre-`imageStorageKey` data) remain statically served and are not gated.

## Book Asset Storage

- Book page images persist a canonical `imageStorageKey`; display URLs always point at the access-checked image route above, never at the raw storage location.
- Reads fall back to legacy `imagePath` values for older records.
- `BOOK_STORAGE_DRIVER` supports:
  - `local` (dev only) — writes under `storage/books/...` (outside `public/`), with read fallback to legacy `public/books/...` files.
  - `remote` — generic HTTP origin (`PUT`/`GET`/`DELETE` with a bearer token); the image route streams bytes through the app.
  - `supabase` — Supabase Storage private bucket (`BOOK_STORAGE_BUCKET`); the image route 302-redirects to a short-lived (300s) signed URL after the access check passes.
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
