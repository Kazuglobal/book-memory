# Data Deletion Runbook

Use this runbook for support requests that ask to delete generated books, share URLs, or submitted content.
Stack: Cloudflare Workers + D1 (`omoide-ehon-production-db`) + private R2 (`omoide-ehon-production-assets`).
Replace the names with the staging ones (`omoide-ehon-staging-db` / `omoide-ehon-staging-assets`, `--env staging`) when rehearsing.

Rewritten 2026-09-23 (review 2026-09-02, P-3). The previous version described the retired
`public/books` / HTTP remote-driver storage and time-limited share links.

## Intake

- Confirm the requester can identify the affected book, share URL, shelf, checkout email, or support thread.
- For owner-only book deletion, ask the requester to use the book page (「この絵本を削除」) when possible.
  That path deletes R2 assets, the D1 row, and the interview's cover preview in one step.
- For manual support deletion, confirm the requester controls the checkout email or another account-specific
  identifier before deleting data. Record the verification method.

## Where the data lives

| Data | Location |
|------|----------|
| Book, pages, share links, likes, comments | D1 `Book`, `Page`, `ShareLink`, `BookLike`, `BookComment` (cascade from `Book`) |
| Page images and dedicated cover | R2 `books/{bookId}/...` |
| Free cover preview (may depict the user) | R2 key in `Interview.previewStorageKey` (`interviews/{interviewId}/...`) |
| Interview answers | D1 `Interview`, `InterviewTurn` |
| Purchase / group-payment email | D1 `Payment.email`, `ShelfPack.email` |
| Recovery magic-link tokens | D1 `RecoveryToken` (email + hashed token id) |

## Generated books and images

Preferred: the owner deletes the book in the app (`DELETE /api/books/[bookId]`). Manual procedure:

```bash
# 1. Look up the book and its interview
npx wrangler d1 execute omoide-ehon-production-db --env production --remote \
  --command "SELECT id, interviewId, status FROM Book WHERE id = '<bookId>'"

# 2. Delete the R2 objects first (list, check, then delete each key)
npx wrangler r2 object list omoide-ehon-production-assets --prefix "books/<bookId>/"
npx wrangler r2 object delete "omoide-ehon-production-assets/books/<bookId>/<key>" --remote

# 3. Then delete the D1 row (pages, share links, likes, comments cascade)
npx wrangler d1 execute omoide-ehon-production-db --env production --remote \
  --command "DELETE FROM Book WHERE id = '<bookId>'"
```

- Always list before deleting and confirm the keys belong to the requested book.
- If a `Payment` row references the book, keep the payment row (accounting) — `Payment.bookId` is
  nullable; set it to `NULL` before deleting the book if the foreign key blocks the delete.

## Cover preview images

Deleted automatically when the interview's book finishes generating and when the book is deleted.
For a manual request (e.g. an interview that was never purchased):

```bash
npx wrangler d1 execute omoide-ehon-production-db --env production --remote \
  --command "SELECT previewStorageKey FROM Interview WHERE id = '<interviewId>'"
npx wrangler r2 object delete "omoide-ehon-production-assets/<previewStorageKey>" --remote
npx wrangler d1 execute omoide-ehon-production-db --env production --remote \
  --command "UPDATE Interview SET previewStorageKey = NULL WHERE id = '<interviewId>'"
```

Keep `previewGeneratedAt` so the one-preview-per-interview rule still holds.

## Share links

- Share URLs do not expire (`SHARE_EXPIRY_DAYS = 36500`). Revoke them immediately on request.
- Owner path: the share dialog's public toggle (`PATCH /api/books/[bookId]/share`) unpublishes the book,
  which also removes it from shelf views.
- Manual: `UPDATE ShareLink SET isPublic = 0 WHERE bookId = '<bookId>'` (or delete the rows).

## Interview and shelf content

- Delete or anonymize interview turns, author names, shelf participant labels, and generated book data
  according to the confirmed request scope.
- Shelf deletion (`DELETE /api/shelves/[shelfId]`) detaches interviews and removes shelf listings; it does
  not delete books. Delete books separately if requested.
- Share-page comments: the book owner and the shelf organizer can delete them from the share page
  (`DELETE /api/share/[uuid]/comments/[commentId]`, review PR-3). For support requests, delete manually:
  `DELETE FROM BookComment WHERE id = '<commentId>'`.

## Email retention (audit M-2 / D-2, review 2026-09-02 P-1)

- `Payment.email` and `ShelfPack.email` are kept for bookkeeping and the email-based recovery flow (`/recover`).
- Retention: emails older than **3 years** (1095 days) are replaced with `redacted@retention.invalid` by the
  daily Worker cron `30 3 * * *` → `/api/cron/redact-emails` (`src/lib/emailRetention.ts`). The same job deletes
  `RecoveryToken` rows that expired more than 30 days ago.
- Check the job: search Workers Logs for `[EMAIL_RETENTION]` (success) or `[ALERT][email_retention_error]`.
- Manual run (operator): `curl -X POST -H "Authorization: Bearer $CRON_SECRET" https://<host>/api/cron/redact-emails`.
- `scripts/redact-old-payment-emails.mjs` is legacy: it only reaches a `DATABASE_URL` database and cannot touch D1.
- On an explicit deletion request, redact that requester's emails immediately (keep the rows for accounting):

```bash
npx wrangler d1 execute omoide-ehon-production-db --env production --remote --command \
  "UPDATE Payment SET email = 'redacted@retention.invalid' WHERE email = '<email>';
   UPDATE ShelfPack SET email = 'redacted@retention.invalid' WHERE email = '<email>';
   DELETE FROM RecoveryToken WHERE email = '<email>';"
```

- Redacted payments can no longer be recovered via the `/recover` magic-link flow. Warn the requester first
  if they still own books.

## Verification

- The book URL returns 404 for the requester, and `/api/books/[bookId]/pages/[pageId]/image` returns 404.
- Public share URLs no longer expose the deleted book.
- `wrangler r2 object list --prefix "books/<bookId>/"` returns no objects.
- Record the support ticket, requester verification method, deletion timestamp, and operator.
