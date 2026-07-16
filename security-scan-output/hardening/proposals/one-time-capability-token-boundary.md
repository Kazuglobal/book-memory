# Security Hardening Proposal: One-time capability-token boundary

## Decision

The recovery route and the three owner-cookie families currently prove integrity
with HMACs, but integrity is not redemption or server-side expiry. E-REC-001
(Recovery token replay) is reportable and currently lacks consume state. The
suppressed E-OWN-001, E-OWN-002, and E-OWN-003 candidates show the neighboring
risk: a saved deterministic cookie remains valid after browser Max-Age. I
inspected the recovery and ownership helpers, route sinks, candidate ledgers, and
threat model. I did not run a live mail, database, or browser flow.

I recommend Option 2, a central scoped capability broker, but only after Option
1's recovery jti pilot proves the UX and scanner behavior. This gives us one
server-enforced meaning for audience, resource, issued-at, expiry, redemption,
and revocation without pretending that no-store headers are a session boundary.

## Executive Recommendation

There are two serious options:

1. **Option 1 — Add per-flow jti and server-side consume.** Start with hashed
   recovery jti rows and atomic consume, then add issued-at/expiry checks to
   book, interview, and shelf owner sessions.
2. **Option 2 — Central scoped capability broker.** Issue and consume all recovery,
   owner, and checkout capabilities through a shared broker that returns a
   short-lived confirmation session before long-lived application access.

Option 1 should be the recovery pilot because it is small and directly closes
E-REC-001. Option 2 is the durable boundary when multiple bearer families need
the same semantics. We should preserve exact payment-session and cron checks;
the broker is not a replacement for those controls.

## Evidence

| Evidence | Finding or document | What it establishes |
| --- | --- | --- |
| E-REC-001 | Recovery token replay | verifyRecoveryToken checks HMAC/expiry, then GET mints owner cookies without consuming a jti; one URL can be replayed for 30 minutes. |
| E-OWN-001 | Book owner cookie expiry | Server HMAC verification has no time claim after browser Max-Age; a saved value remains accepted until salt/secret rotation. |
| E-OWN-002 | Interview owner cookie expiry | The interview cookie has the same browser-only lifetime property with a 30-day Max-Age. |
| E-OWN-003 | Shelf owner cookie expiry | The shelf cookie has deterministic verification beyond its 180-day Max-Age. |
| E-REC-ENUM | Recovery email response discrepancy | Uniform POST responses are an intentional privacy control and remain necessary. |
| E-NOISSUE | Payment/cron/access-control closures | Existing exact-match claims, same-origin gates, and production cron auth must stay in place. |

E-REC-001 is canonical. E-OWN-001/002/003 were suppressed from the canonical
report set but are important variant evidence because they share the same
integrity-without-time invariant. The evidence maps in this proposal use those
reader-facing titles so the option comparison remains self-contained.

## Current Design And Failure Mode

The recovery POST signs an email and a 30-minute expiry. The GET verifier checks
the signature and expiry, finds paid books, and sets a deterministic owner cookie
for each book. There is no consumed-token record. A no-store redirect changes
cache behavior, not the server acceptance branch.

Book, interview, and shelf owner cookies are similarly HMAC-bound to a resource
ID and persistent salt. Their Max-Age values are browser instructions; the
server recomputes the same expected HMAC without checking current time. We can
therefore carry a copied cookie past 180 or 30 days and still reach owner-only
sinks. This does not mean the HMAC is forgeable; it means the capability is not
redeemed or expired by the server.

The desired boundary is a state transition, not a string comparison:
issued -> (audience/resource/expiry valid) -> atomically consumed -> short-lived
session -> owner sink. Link scanners and retries must not silently consume the
user's only capability.

## Desired Invariants

- A recovery capability is consumed at most once, atomically, before owner-cookie
  minting.
- Every owner session has server-enforced issued-at and expiry independent of
  browser Max-Age.
- Capabilities carry explicit audience, resource, operation, and key version;
  cross-domain HMAC reuse fails.
- Confirmation is explicit and no-store so email scanners cannot spend a
  capability before the user acts.
- Revocation and secret rotation can invalidate capabilities without deleting
  customer data.
- Uniform recovery POST responses and payment/cron checks remain unchanged.

## Constraints And Non-Goals

We assume a balanced profile and no measured mail-scanner, latency, or storage
budget. The proposal does not add accounts, change public share semantics, or
claim to fix the deferred moderation prompt-injection work. Long-lived owner
cookies may remain as a compatibility shell during migration, but their server
verifier must reject expired capabilities once the drain window ends.

## Before Architecture

The current bearer path is shown in
[one-time-capability-token-boundary-before.mmd](../diagrams/one-time-capability-token-boundary-before.mmd).
A browser URL or cookie flows to a route-specific HMAC check, then directly to an
owner sink. No component owns redemption, audience, or server expiry.

## Options

### Option 1: Add per-flow jti and server-side consume

We add a recoveryToken table keyed by a random jti hash, email, expiry, and
status. GET verifies HMAC, then performs an atomic delete/update where jti is
unspent and expiresAt is in the future. Only the winner calls
findRecoverableBooks and mints cookies. To avoid link scanners consuming the
capability, the first GET can render a no-store confirmation page carrying a
short-lived confirmation cookie; the explicit POST performs the consume. The
same pattern then extends to owner sessions with issued-at/expiry claims and
server-side revocation.

This is the strongest incremental case. It directly closes E-REC-001 with one
schema and one route, while letting us observe real scanner behavior before
touching every owner cookie. It also makes the suppressed expiry candidates
actionable without centralizing all flows immediately. The concern is divergence:
book, interview, shelf, checkout, and recovery can each choose different TTLs,
audiences, and error semantics. We must publish a shared schema contract even if
the storage tables remain flow-local.

The after view is
[one-time-capability-token-boundary-flow-local-jti-after.mmd](../diagrams/one-time-capability-token-boundary-flow-local-jti-after.mmd).

| Change | Before | After | Security consequence | Cost |
| --- | --- | --- | --- | --- |
| Recovery redemption | Stateless HMAC/exp | Atomic jti consume | Same URL cannot mint cookies twice | Indexed transaction |
| Owner expiry | Browser Max-Age only | Server issued-at/expiry | Saved cookies stop working after TTL | Verifier/schema change |
| Scanner handling | GET immediately mints | GET confirmation, POST consume | Scanner cannot spend capability silently | Extra UX step |
| Ownership | Flow-specific helpers | Shared schema guidance, local stores | Better semantics; drift still possible | Multiple migrations |

Security improves with high confidence for the direct replay paths. Performance
likely regresses by one indexed transaction and an extra confirmation request,
but we need p95 data rather than a guess. Memory is bounded by expiry cleanup.
Reliability improves because duplicate clicks become explicit used/expired
responses, although a poorly designed scanner flow can create support tickets.
Operability gains replay telemetry but adds cleanup and support lookup. Migration
requires dual issuance and a bounded legacy drain; rollback can stop new issuance
while retaining old verification until the drain expires.

### Option 2: Central scoped capability broker

The broker issues a capability containing a random identifier, audience
(book-recovery, book-owner, interview-owner, shelf-owner, or checkout), resource
ID, operation, issued-at, expiry, and key version. It stores only a hash and
supports atomic consume, revoke, and introspection without returning token
material. A recovery URL first opens a no-store confirmation page; an explicit
action consumes the capability and creates a short-lived confirmation session.
Owner routes exchange that session for a server-checked owner capability rather
than trusting browser Max-Age. The broker can use Prisma transactions or a
strongly consistent KV primitive; an external service is not required for the
first release.

The strongest case is consistency. We can make audience and resource checks
unrepresentable at call sites by requiring a typed broker request. Recovery,
book, interview, and shelf flows all get the same replay, expiry, and revocation
semantics. The central authority is also a high-value target, so we should keep
the broker narrow: it issues no content, has no Stripe mutation authority, and
returns only capability state.

The after view is
[one-time-capability-token-boundary-capability-broker-after.mmd](../diagrams/one-time-capability-token-boundary-capability-broker-after.mmd).

| Change | Before | After | Security consequence | Cost |
| --- | --- | --- | --- | --- |
| Issuance | Route-specific HMAC payloads | Typed broker capability | Audience/resource scope is explicit | New module and key versioning |
| Redemption | Stateless comparison | Atomic broker consume | Replay is rejected across flows | Store transaction/round trip |
| Session lifetime | Browser Max-Age | Server-issued short session | Copied cookies expire server-side | Session rows/lookup |
| Recovery UX | Immediate redirect | Confirmation then consume | Mail scanners cannot burn links | Extra page and telemetry |
| Revocation | Secret/salt rotation only | Per-capability revoke plus rotation | Incident response is targeted | Revoke index and tooling |

Security improves most broadly, but the broker becomes a critical dependency.
Performance likely regresses by issuance/consume store operations; memory remains
bounded by expiring hashes and session rows. Reliability is uncertain until we
exercise store failover: a broker outage can affect recovery and owner entry at
once. Operability is mixed—one audit stream is simpler to monitor, but key
rotation, retention, and break-glass support need runbooks. Migration is the
largest cost because legacy cookies must drain without stranding users. We should
start with recovery, then interview/book/shelf, and retain a read-only legacy
verifier during a measured window.

## Comparison

| Dimension | Option 1 — flow-local jti | Option 2 — capability broker |
| --- | --- | --- |
| Security | Direct recovery fix; expiry variants improve per flow | Shared replay, scope, expiry, and revocation semantics |
| Performance | One flow-local transaction and confirmation | Broker transaction for every issuance/consume |
| Memory | Bounded per-flow hash rows | Bounded central capability/session indexes |
| Reliability | Failure isolated to one flow | Cross-flow dependency; requires replication/failover |
| Operability | Several cleanup/metrics paths | One audit surface, stronger runbook requirements |
| Migration | Recovery-first, incremental | Multi-flow drain and compatibility work |

Option 1 gives us a low-risk learning loop. Option 2 is compelling only when
we value consistent semantics across all bearer families enough to accept a
shared dependency.

## Recommendation

I recommend Option 2 as the target architecture, with Option 1 as the recovery
pilot and fallback. The deciding evidence is the shared root cause across
E-REC-001 and E-OWN-001/002/003: browser lifetime and HMAC integrity are being
used as substitutes for server redemption state. If product constraints reject
an extra confirmation step or broker latency, Option 1 should win and the
contract/schema should still be shared. We should not weaken E-REC-ENUM's uniform
response or the exact payment/cron controls while migrating.

## Evidence Coverage And Residual Risk

| Evidence | Effect | Tactical fix during migration | Residual risk |
| --- | --- | --- | --- |
| E-REC-001 — Recovery token replay | addresses | Add jti consume before cookie mint | Mailbox or URL disclosure still grants one use |
| E-OWN-001 — Book owner cookie expiry | mitigates | Add server expiry to verifier; rotate salts on incident | Legacy cookies remain during drain |
| E-OWN-002 — Interview owner cookie expiry | mitigates | Add server expiry and audience | Existing copied cookies may work until drain |
| E-OWN-003 — Shelf owner cookie expiry | mitigates | Add server expiry and audience | Join-token and owner semantics remain separate |
| E-REC-ENUM — Recovery email response discrepancy | unaffected | Keep uniform POST response | Timing/operational side channels need monitoring |
| E-NOISSUE — Payment/cron/access-control closures | unaffected | Preserve exact-match and same-origin gates | Broker bugs must not broaden payment authority |

## Migration And Rollout

We should start with recovery: issue a random jti, render a confirmation page on
GET, consume atomically on explicit POST, and emit no token or email in logs.
Measure scanner-triggered GETs, confirmation completion, replay denials, and
support contacts. Then add server expiry to one owner family at a time, using a
dual verifier that records legacy use without accepting expired capabilities after
the agreed drain. The broker can be introduced behind a capability-version flag;
rollback stops new issuance, keeps the legacy verifier for the bounded window, and
revokes broker keys if compromise is suspected.

## Validation Plan

- Redeem one recovery token twice serially and concurrently; exactly one consume
  may mint cookies.
- Send scanner-like GETs without confirmation and verify no cookie is issued.
- Advance clock beyond token and owner-session expiry; server rejects copied values.
- Try cross-resource, cross-audience, malformed, and key-version-mismatch tokens.
- Exercise Prisma/KV outage, retry, and failover; no capability may be consumed
  twice after recovery.
- Benchmark issuance/consume p50/p95, row/index growth, and confirmation drop-off.
- Run existing recovery, ownership, checkout, and same-origin suites unchanged.

## Implementation Work Packages

1. Define typed capability fields and hashes: audience, resource, operation,
   issuedAt, expiresAt, jti, keyVersion, and status.
2. Add atomic consume/revoke storage and cleanup indexes.
3. Implement scanner-safe recovery confirmation and telemetry.
4. Migrate book, interview, and shelf owner verifiers with server expiry.
5. Add key rotation, replay alerts, support lookup, and compatibility drain
   tooling.

## Open Questions

- What confirmation lifetime and scanner heuristics fit the email provider mix?
- Can Prisma/KV provide atomic consume under regional failover?
- Which legacy cookie drain period is acceptable for support and privacy?
- Should checkout claim capabilities join the broker only after payment invariants
  remain independently enforced?
