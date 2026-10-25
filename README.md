# omoide-ehon

`omoide-ehon` is a Next.js application that turns an interview into a generated picture book. Production runs on Cloudflare Workers through OpenNext, with D1 for relational data, private R2 for generated images, Gemini for content generation, and Stripe for checkout.

## Access Model

- Interview continuation is private to the browser that created the interview. The app stores an owner cookie per interview and per generated book.
- Direct `/book/{bookId}` access is owner-only. Public reading should use `/share/{uuid}` links.
- Public shelf pages only show books that currently have a live public share link.
- If `BOOK_OWNER_SECRET` or `INTERVIEW_OWNER_SECRET` changes, previously issued owner cookies stop working.
- Page images are revocation-aware (`SEC-007` fixed): storage-backed images are only served through `GET /api/books/{bookId}/pages/{pageId}/image`, which allows the book owner (cookie) or anyone while the book has a live public share link, and returns 404 once every share link is private or expired. Legacy `imagePath` values are hidden until migrated to canonical storage keys. Old `/books/` and `/interviews/` static URLs return 404.

## Book Asset Storage

- Book page images persist a canonical `imageStorageKey`; display URLs always point at the access-checked image route above, never at the raw storage location.
- Older records require canonical storage keys before their images are displayed.
- `BOOK_STORAGE_DRIVER` supports:
  - `local` (dev only) — writes under `storage/books/...` (outside `public/`), with read fallback to quarantined `storage/legacy-public/books/...` files.
  - `r2` (Cloudflare staging/production) — stores private objects through the `BOOK_ASSETS` binding. Images remain same-origin and are streamed only after the owner/share gate passes.
  - `remote` — generic HTTP origin (`PUT`/`GET`/`DELETE` with a bearer token); the image route streams bytes through the app.
- Unsupported `BOOK_STORAGE_DRIVER` values fail fast so misconfigured deployments do not silently ship with broken image paths.

## Cloudflare Runtime

- `wrangler.jsonc` declares independent staging/production D1 and private R2 bindings, static assets, cron schedules, and `DEPLOYMENT_TIER` runtime gates.
- `migrations/0001_cloudflare_d1_baseline.sql` is the authoritative production schema. Critical multi-row payment, shelf-pack, and regeneration flows use D1 atomic batches and database triggers because Prisma's D1 adapter does not provide transactional `$transaction` semantics.
- Production rate limiting uses an atomic D1 UPSERT. Workers KV is deliberately not used as a security counter because its reads are eventually consistent.
- See [Cloudflare deployment](./docs/operations/cloudflare-deployment.md), [data migration](./docs/operations/cloudflare-data-migration.md), and [backup/restore](./docs/operations/database-backup-restore-runbook.md).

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

For a production-like local Worker preview, apply the local D1 migration and run:

```bash
npm run db:migrate:local
npm run preview
```

## Stripe Local Testing

The full Stripe CLI setup and manual verification flow is documented in [docs/stripe-local-testing.md](./docs/stripe-local-testing.md).

## Verification Commands

Run the complete unit/route suite and type check:

```bash
npm test
npm run typecheck
```

Run a production build sanity check:

```bash
npm run build
npm run build:worker
npm run build:worker:staging
npm run build:worker:production
```
