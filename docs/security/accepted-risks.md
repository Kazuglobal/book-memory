# Accepted release risks

## AR-001 — Accountless ShelfPack participant identity

- Status: accepted for the first staged Cloudflare release (re-evaluated 2026-11-28)
- Severity: Medium
- Security scan: `f10bca1a-3f1b-491d-9a67-cb7c3184cfb5`
- Accountable role: the configured `SUPPORT_MONITORING_OWNER`
- Review deadline: 2027-02-28 (renewed from 2026-11-11; re-evaluate earlier if pack limits are raised, user accounts are introduced, or within 90 days after production cutover)

The application deliberately uses one shared shelf URL and browser-bound, signed owner cookies instead of accounts or an organizer-managed participant roster. Clearing cookies or using another browser creates a new accountless participant identity, so a holder of the shared URL can consume more than one remaining prepaid seat.

This risk is accepted only because the total loss is bounded by seats already purchased for that shelf: D1 triggers prevent oversubscription, no additional organizer charge can be created, each redemption requires a completed shelf interview, and D1-backed abuse limits constrain automated attempts. The purchase UI now states that the shared URL is the participation credential and warns organizers to restrict distribution and monitor remaining seats.

Release conditions:

- Do not market the control as a verified “one human, one seat” guarantee.
- Treat two or more concurrent redemptions for different interviews owned by
  the same browser as part of this acceptance: the read-before-claim check may
  not observe the other request before both atomic seat claims commit.
- Keep the current maximum pack size and D1 atomic seat limit until this risk is reviewed.
- Alert support on unusual rapid seat consumption using the stable
  `[ALERT][shelf_pack_rapid_consumption]` Workers Logs event. Route it to the
  support owner and provide an incident/refund path. The signal contains only
  the pack ID, count, window, and action; it must not include email or interview text.
- Replace this acceptance with organizer-issued, single-use participant tokens or a verified account/email identity before offering higher-value or unbounded packs.

### Review log — 2026-11-28 (ISS-05)

- **Trigger**: Scheduled review deadline (`2026-11-11`) elapsed prior to production cutover.
- **Verified controls still intact**:
  - `SHELF_PACK_CONFIG` remains capped at `minSeats: 2`, `maxSeats: 50` (`src/lib/constants.ts`).
  - D1 `Payment_claim_shelf_pack_seat` trigger atomically enforces `seatsUsed < seatsTotal`, `status = 'paid'`, matching `plan`/`email`/`shelfId`, and `amountYen = 0` (`migrations/0001_cloudflare_d1_baseline.sql:267-286`).
  - Rapid consumption alerting `[ALERT][shelf_pack_rapid_consumption]` (3 claims / 60s, no PII) remains active (`src/lib/shelfPack.ts:25-43`).
  - Purchase UI still displays the accountless-credential warning (`panel.accessNote` in `src/components/ShelfPackPanel.tsx:140-142`).
  - Duplicate same-interview redemption via abandoned card checkout was additionally closed in `SEC-01` (`db57920`).
- **Decision**: Continue bounded acceptance through `2027-02-28` while production launch and user-account decisions remain unchanged. Permanent mitigation path: organizer-issued single-use join codes (`ShelfInviteToken`) if pack limits exceed 50 seats or fraud alerts occur in production.
