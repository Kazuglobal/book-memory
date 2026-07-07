# Data Deletion Runbook

Use this runbook for support requests that ask to delete generated books, share URLs, or submitted content.

## Intake

- Confirm the requester can identify the affected book, share URL, shelf, checkout email, or support thread.
- For owner-only book deletion, ask the requester to use the authenticated book page when possible.
- For manual support deletion, confirm the requester controls the checkout email or another account-specific identifier before deleting data.

## Generated Books and Images

- Book deletion must call the storage driver before deleting the database row.
- Local storage deletes `public/books/{bookId}`.
- Remote storage sends `DELETE {BOOK_STORAGE_BASE_URL}/books/{bookId}` with `BOOK_STORAGE_WRITE_TOKEN`.
- A remote `404` is treated as already deleted.
- Non-404 remote delete failures must stop the database deletion so orphaned images are not silently left behind.

## Share Links

- Public share links can be revoked by expiring or deleting the related `shareLink` row.
- Shared links are already time-limited; deletion requests should still revoke active links immediately.

## Interview and Shelf Content

- Delete or anonymize interview turns, author names, shelf participant labels, and generated book data according to the confirmed request scope.
- If a payment record must be retained for accounting or dispute handling, keep only the minimum required payment metadata and remove generated content references where possible.

## Payment Email Retention (audit M-2 / D-2)

- `Payment.email` is kept for bookkeeping and for the email-based book recovery flow (`/recover`).
- `ShelfPack.email` (幹事まとめ払いの連絡先) is kept for bookkeeping and follows the
  same retention window (audit D-2, 2026-07-07).
- Retention policy: redact emails on payments and shelf packs older than **3 years**
  (1095 days) by default.
- Run monthly:
  - Dry run: `node scripts/redact-old-payment-emails.mjs`
  - Apply: `node scripts/redact-old-payment-emails.mjs --apply`
  - The script covers both `Payment.email` and `ShelfPack.email`.
- On an explicit deletion request, redact that requester's payment and shelf-pack
  emails immediately (keep the rows themselves for accounting):
  set `email` to `redacted@retention.invalid` for the matching rows.
- Note: redacted payments can no longer be recovered via the `/recover` magic-link flow.
  Warn the requester before redacting if they still own books.

## Verification

- Confirm the book URL no longer resolves for the requester.
- Confirm public share URLs no longer expose the deleted book.
- Confirm generated image URLs return deleted or unavailable responses from the configured asset provider.
- Record the support ticket, requester verification method, deletion timestamp, and operator.
