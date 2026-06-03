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
| SEC-007 | Medium | Documented | Page image assets are served outside the ShareLink gate. `GET /api/share/[uuid]` enforces `isPublic` (403) and `expiresAt` (410) for text, but images bypass this: the local driver serves `public/books/{bookId}/pages/{pageId}.png` statically and the remote driver returns a bare, unsigned bucket URL, with no `middleware.ts` to re-check. Turning a share private or hitting the 30-day expiry therefore revokes text but not images for a holder of the image URL. | Documented 2026-06-03; remediation deferred. Revocation-completeness gap only — the URL still requires a valid book/page CUID disclosed solely through a live share response. Remediation: move images out of `public/` and serve them via an access-checked route that re-runs the share gate, or mint short-lived signed URLs only after the ShareLink check passes for the remote driver. See README Access Model. |
| OPS-001 | Medium | Documented | Overseas launch requires human-reviewed legal, tax, refund, and data deletion operations that cannot be fully automated in code. | Release checklist and production operations docs define required external completion items before release approval. |

Residual risk:
- Human legal review, Stripe Tax/multi-currency setup, managed database backups, and object-storage lifecycle policies must be completed in the production provider consoles before launch.
- Full end-to-end checkout requires live or pre-production Stripe credentials and cannot be proven with repository-only tests.
- SEC-007 image revocation is not yet enforced: a recipient who captured a page-image URL while a share was live can keep fetching it after the share is made private or expires. Close this before relying on share revocation/expiry as an access control for images.
