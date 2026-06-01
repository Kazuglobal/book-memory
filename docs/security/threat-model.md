# Repository Threat Model: omoide-ehon

## Product Surface

`omoide-ehon` is a Next.js App Router application that collects interview answers, generates a personalized picture book with Gemini, accepts Stripe Checkout payments, stores generated page images, and exposes private owner-only editing routes plus public share links.

## Assets

- Interview answers and author names.
- Generated book text, generated image prompts, and generated page images.
- Owner cookies for interviews, books, and checkout claims.
- Stripe checkout sessions, payment intent identifiers, customer emails, plan and amount metadata.
- Share link UUIDs and shelf join tokens.
- Gemini, Stripe, database, rate limit store, and storage service secrets.
- Legal disclosure and contact configuration.

## Trust Boundaries

- Browser to Next.js route handlers.
- Public share pages to owner-only edit/generation flows.
- Next.js server to Prisma database.
- Next.js server to object storage for book page images.
- Next.js server to Stripe APIs and Stripe webhook requests back to the app.
- Next.js server to Gemini text/image generation APIs.
- CDN/proxy headers to app-side client key extraction.

## Attacker-Controlled Inputs

- All request bodies, route params, query params, and cookies.
- `Origin`, `Referer`, forwarded client IP headers, and all non-provider request headers.
- Shelf names, author names, interview answers, edited titles, and edited page text.
- Public share UUIDs, shelf join tokens, and book/interview IDs in URLs.
- Stripe webhook payloads before signature verification.
- Gemini responses before schema validation.

## Security Invariants

- Direct interview and book routes must remain owner-only.
- Public reading must go through live, public, unexpired share links.
- A user must not be able to edit, regenerate, delete, or share a book without a valid owner cookie.
- A user must not be able to continue or complete an interview without a valid interview owner cookie.
- Checkout success must not claim ownership without the matching checkout claim cookie and matching Stripe session.
- Stripe webhooks must only be processed after signature verification and payment/session metadata consistency checks.
- Generated content must be schema-validated before persistence.
- Production must not depend on process-local rate limits, SQLite, or local filesystem image persistence.
- Secrets must come from environment variables and must not be returned in API responses or committed to the repository.

## Primary Failure Modes

- Broken access control between private owner routes and public share routes.
- CSRF against cookie-authenticated edit/share/delete/checkout actions.
- Host header or open redirect bugs in checkout success/cancel URL generation.
- Replay or mismatch in Stripe webhook/payment processing.
- Rate limit bypass in production due to memory-only counters or spoofed IP headers.
- Local filesystem image storage or SQLite use in serverless production causing data loss.
- Prompt injection or malformed Gemini output causing unsafe persistence or unintended disclosure.
- XSS from user-editable book text, titles, author names, or generated content.
- Overly broad CSP allowances that hide script injection issues.
- Privacy/legal gaps for overseas users, especially deletion requests and AI data-use disclosure.

## Assumptions

- Stripe remains the source of truth for payment completion.
- Gemini is an external untrusted processor; app code must validate outputs and avoid sending unnecessary secrets.
- Public share links are bearer URLs and should be treated as public until revoked or expired.
- Owner cookies are acceptable for the first release, but they are browser-bound and not a substitute for account recovery.
- Production deployment will provide HTTPS, a trusted reverse proxy, shared rate limiting, production database, and external object storage.

