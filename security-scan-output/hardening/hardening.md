# Security Hardening Review: omoide-ehon

## Evidence Basis

This derived review is based on the completed scan snapshot snapshot_20260714T142500+0900,
its sealed manifest/findings/coverage records, four canonical writeups, the detailed
candidate receipts, and direct source inspection. The manifest records a placeholder
snapshot digest and no target revision, so source drift is unknown. It also
records a findings.json hash that differs from the current file hash; we retain
that mismatch as a validation limitation and do not claim sealed hash parity.
The current working-tree fixes are described as tactical state, not silently
treated as the scanned vulnerable revision. I inspected the preview, Gemini, recovery, and
ownership boundaries directly. No live Gemini, email, Prisma, or KV runtime was
available, and no source or report artifact was edited.

The evidence set includes four reportable findings: Preview generation claim-after-
provider race (E-INT-001), Recovery token replay (E-REC-001), Gemini retry quota
undercount (E-GEM-001), and Gemini raw response logging (E-GEM-002). Suppressed or
deferred rows are carried into the proposals where they constrain the design:
Preview image pre-auth BLOB load (E-INT-002), book/interview/shelf owner-cookie
expiry variants (E-OWN-001/002/003), uniform recovery response (E-REC-ENUM), and
LLM moderation prompt injection (E-GEM-003).

## Constraints

We use a balanced profile with no measured latency, memory, or provider-cost
budget. Existing tactical fixes remain mandatory during any migration. We assume
a first broker can run in-process with Prisma/KV; a new service is not required.
Non-goals are changing public-share semantics, weakening same-origin/payment/cron
gates, or claiming to solve deferred model-integrity work.

## Opportunity Portfolio

| Opportunity | Evidence | Options | Recommendation | Proposal |
| --- | --- | --- | --- | --- |
| Central provider-attempt budget and lease boundary | Preview claim-after-provider race (E-INT-001), Gemini retry quota undercount (E-GEM-001), metadata-only logging (E-GEM-002); pre-auth image load remains separate (E-INT-002) | 1. Local pre-provider leases and per-attempt guards; 2. Central provider-attempt broker | Ship Option 1 immediately; pilot and adopt Option 2 when shared provider budgets or new callers justify the broker | [Provider-attempt budget and lease](proposals/provider-attempt-budget-lease.md) |
| One-time capability-token boundary | Recovery token replay (E-REC-001) plus owner-cookie expiry variants (E-OWN-001/002/003); uniform response and payment/cron closures remain controls | 1. Flow-local jti consume; 2. Central scoped capability broker | Pilot Option 1 on recovery; target Option 2 for shared replay, expiry, audience, and revocation semantics | [One-time capability boundary](proposals/one-time-capability-token-boundary.md) |

These are complementary rather than competing projects. The first controls
expensive external work; the second controls authority-bearing browser
capabilities. We should not merge them into one generic gateway: each has a
different failure mode and availability budget.

## Recommendation Summary

I recommend a staged portfolio. First, retain and test the current pre-provider
preview lease, per-attempt quota, and metadata-only logging while introducing
metrics. In parallel, pilot a recovery jti and confirmation exchange. Those
changes are proportionate and give us measurements. If another provider caller
or contractual spend cap appears, adopt the central provider broker. If owner
cookie variants continue to multiply or incident response needs targeted
revocation, graduate the recovery pilot into the central capability broker.

What gives me pause is dependency concentration. A provider broker outage can
deny generation, and a capability broker outage can deny recovery or owner
entry. We should therefore keep local authorization predicates, stale-lease
recovery, and a bounded compatibility drain even after the structural options
ship.

## Next Decisions

- Agree p95 latency, attempt-budget, and broker availability thresholds.
- Select the recovery confirmation UX and scanner-handling policy.
- Decide whether Prisma/KV atomic guarantees are sufficient or a replicated
  service is warranted.
- Approve shadow metrics and a migration flag before enforcing either broker.
- Preserve the deferred E-GEM-003 model-integrity investigation and the
  E-INT-002 pre-auth BLOB query-ordering fix as separate work.
