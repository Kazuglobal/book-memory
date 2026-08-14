# Accepted release risks

## AR-001 — Accountless ShelfPack participant identity

- Status: accepted for the first staged Cloudflare release
- Severity: Medium
- Security scan: `f10bca1a-3f1b-491d-9a67-cb7c3184cfb5`
- Accountable role: the configured `SUPPORT_MONITORING_OWNER`
- Review deadline: 2026-11-11, or earlier if pack limits are raised or user accounts are introduced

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
