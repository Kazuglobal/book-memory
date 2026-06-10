# Security Finding Discovery Report

Date: 2026-05-13

Scope:
- Cookie-authenticated and mutating API routes under `src/app/api`.
- Checkout and Stripe webhook boundary.
- Book/interview ownership checks.
- Production configuration gates, storage driver, and rate limiting.
- Legal/privacy and AI data-use surfaces needed before release.

Method:
- Reviewed security-sensitive routes and helpers by source inspection.
- Checked CSRF/origin handling, IDOR paths, webhook verification, open redirect risk, local persistence risk, and production-only runtime requirements.
- Validated with focused Vitest suites, TypeScript, Next build, and browser smoke tests where available.

Findings:

| ID | Severity | Status | Summary | Resolution |
| --- | --- | --- | --- | --- |
| SEC-001 | High | Fixed | Mutating same-origin checks allowed requests with no `Origin` header, leaving a weaker CSRF boundary. | `assertSameOriginRequest` now requires same-origin `Origin` or `Referer` for unsafe methods, while allowing only local development fallback when no configured public URL exists. |
| SEC-002 | High | Fixed | Production could start with local filesystem book storage or incomplete remote storage settings. | `assertProductionRuntimeConfig` now rejects non-remote production storage and requires remote storage URL/write token. |
| SEC-003 | High | Fixed | Production could run without a shared rate-limit store, causing per-instance memory limits to fail under scale. | Production runtime now requires Vercel KV, Upstash Redis REST, or a generic Redis REST rate-limit store. |
| SEC-004 | High | Fixed | Production could run with placeholder/weak ownership secrets. | Runtime now requires non-placeholder `BOOK_OWNER_SECRET` and `INTERVIEW_OWNER_SECRET` values of at least 32 characters. |
| SEC-005 | Medium | Fixed | Production public URLs could be configured as HTTP or malformed values. | Production runtime now requires HTTPS `NEXT_PUBLIC_BASE_URL` and `NEXT_PUBLIC_SITE_URL`. |
| SEC-006 | Medium | Fixed | AI processing disclosure was not visible before creating a shared shelf/interview flow. | Shelf creation now shows external-AI processing and sensitive-information guidance before submission. |
| SEC-007 | Medium | Fixed | Page image assets were served outside the ShareLink gate. `GET /api/share/[uuid]` enforced `isPublic` (403) and `expiresAt` (410) for text, but images bypassed this: the local driver served `public/books/{bookId}/pages/{pageId}.png` statically and the remote driver returned a bare, unsigned bucket URL, with no `middleware.ts` to re-check. Turning a share private or hitting the 30-day expiry therefore revoked text but not images for a holder of the image URL. | Fixed 2026-06-10 in two stages. Stage 1: storage-backed images are only reachable via `GET /api/books/[bookId]/pages/[pageId]/image`, which re-runs the access gate (book owner cookie, or any live public unexpired ShareLink) on every request and streams the bytes; the local driver now writes under `storage/` (outside `public/`) with read fallback for pre-fix files, and `resolveImagePath` never emits raw storage URLs. Stage 2: the `supabase` driver (Supabase Storage private bucket) mints a 300-second signed URL only after the gate passes and the route 302-redirects to it with `Cache-Control: no-store`. Residual: legacy records that only have `imagePath` (no `imageStorageKey`) remain statically served; pre-fix local files under `public/books/` stay exposed until deleted or regenerated. |
| OPS-001 | Medium | Documented | Overseas launch requires human-reviewed legal, tax, refund, and data deletion operations that cannot be fully automated in code. | Release checklist and production operations docs define required external completion items before release approval. |

Residual risk:
- Human legal review, Stripe Tax/multi-currency setup, managed database backups, and object-storage lifecycle policies must be completed in the production provider consoles before launch.
- Full end-to-end checkout requires live or pre-production Stripe credentials and cannot be proven with repository-only tests.
- SEC-007 image revocation is enforced as of 2026-06-10 for storage-backed images. Remaining exposure: legacy `imagePath`-only records and any pre-fix files still present under `public/books/` are not gated; clean these up before relying on revocation for books generated before the fix.
