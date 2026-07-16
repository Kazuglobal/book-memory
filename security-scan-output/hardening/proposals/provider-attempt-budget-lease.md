# Security Hardening Proposal: Central provider-attempt budget and lease boundary

## Decision

We have two reportable resource-control findings in the Gemini path and a closely
related preview race. E-INT-001 (Preview generation claim-after-provider race)
and E-GEM-001 (Gemini retry quota undercount) were fixed tactically in the
current working tree, while E-GEM-002 (Gemini raw response logging) now uses
metadata-only diagnostics. The structural question is whether those properties
should remain distributed across routes and helpers. I inspected the vulnerable
and current source, the four canonical writeups, and the suppressed preview-image
candidate; no live Gemini or KV service was used.

I recommend Option 2, the central provider-attempt broker, after a short Option 1
parity phase. The broker makes the provider-attempt sink the single owner of
budget, lease, retry, and diagnostic policy. Option 1 remains reasonable when a
small change budget matters more than recurrence resistance.

## Executive Recommendation

We should compare exactly two options:

1. **Option 1 — Retain local pre-provider leases and per-attempt guards.** Keep
   the current atomic preview claim, per-attempt quota call, and redacted logging,
   then add inventory, metrics, and concurrency tests.
2. **Option 2 — Central provider-attempt budget and lease broker.** Wrap every
   Gemini attempt in one broker that atomically checks scope lease and attempt
   budget before calling the provider, and emits only correlation-safe metadata.

Option 1 is the safe baseline and should ship immediately because it preserves
the fixes already present. Option 2 is preferable once multiple callers share
the provider budget or a new generation flow is planned. We should not choose a
queue or a new microservice by default: the existing Prisma/KV stores can host
the first broker implementation.

## Evidence

| Evidence | Finding or document | What it establishes |
| --- | --- | --- |
| E-INT-001 | Preview generation claim-after-provider race | The vulnerable revision let concurrent owner requests enter Gemini before the one-preview claim; the current route claims before generation and clears stale/failed leases. |
| E-GEM-001 | Gemini retry quota undercount | Retry fan-out was charged once at the logical wrapper; the current helper charges immediately before each provider attempt. |
| E-GEM-002 | Gemini raw response logging | Malformed provider responses previously crossed into logs; current diagnostics keep attempt metadata and response length only. |
| E-INT-002 | Preview image pre-auth BLOB load | A separate route can materialize a protected image before authorization; provider budgeting does not fix this ordering. |
| E-GEM-003 | LLM moderation prompt injection | Deferred model-integrity work; this proposal does not claim to solve prompt policy. |

E-INT-001 and E-GEM-001 are canonical reportable findings; E-INT-002 and
E-GEM-003 are suppressed/deferred evidence included to keep boundaries honest.
The evidence paths are the canonical writeups under findings/ and the source
locations listed in context.md.

## Current Design And Failure Mode

The preview route now performs an atomic previewGeneratedAt lease before it calls
generateCoverPreview. That is the right per-interview invariant, but it is
route-specific. Gemini image attempts call consumeGeminiQuota immediately before
generateContent, and text callers share retry helpers. A new caller can bypass
those conventions, and route-local lease state does not express a shared
provider budget.

In the vulnerable revision, two requests both read previewGeneratedAt = null and
both reached Gemini; only the later update was deduplicated. Separately, a
timeout or JSON retry performed another provider call without another quota
increment. We should carry that reasoning to the true sink: each provider
attempt, not each logical request, must be admitted, charged, and observable.
The pre-auth BLOB candidate reinforces the boundary rule from the other side:
authorization and resource limits must remain before their own sink, not be
assumed by a downstream broker.

## Desired Invariants

- Every Gemini generateContent attempt has one atomic budget decision.
- A preview interview has at most one active lease; stale leases are reclaimable
  and a worker may persist only while it owns its lease.
- Retry attempts consume budget exactly like first attempts.
- Diagnostics contain attempt number, scope, and response length, never provider
  bodies or prompts.
- Authorization ordering for non-provider sinks (including preview image BLOB
  loads) remains local and is not weakened by the broker.

## Constraints And Non-Goals

We assume a balanced profile with no measured p95 or provider-cost budget. The
proposal does not change Gemini prompt policy, model moderation, ownership
cookies, or the preview-image query shape. Existing tactical fixes remain
required during rollout. A first implementation can be an in-process TypeScript
module backed by Prisma/KV; a separate service is explicitly a later option,
not a prerequisite.

## Before Architecture

The current trust path is shown in
[provider-attempt-budget-lease-before.mmd](../diagrams/provider-attempt-budget-lease-before.mmd).
Routes and helpers each own a slice of the control, while the provider is the
irreversible sink. The important missing edge is a single admission decision
immediately before that sink.

## Options

### Option 1: Retain local pre-provider leases and per-attempt guards

This option keeps the current preview route lease and the helper-level quota and
logging fixes. We add a source inventory that rejects new direct provider calls,
a shared contract test that synchronizes two preview requests, and metrics for
attempts, denials, stale leases, and parse failures. The attractive part is speed:
there is no schema migration or new runtime hop, and the current code already
passes the targeted validation reported for the findings.

The security case is strong for the four known paths. The preview lease is claimed
before Gemini; quota is charged immediately before each attempt; and raw response
content is no longer logged. What gives me pause is recurrence: the invariant
still lives in conventions across geminiClient, geminiImage, and route handlers.
A future provider caller or a bypass around the helper can recreate the same class
of bug. Option 1 also does not address E-INT-002, whose image BLOB must be
authorized before materialization.

The baseline diagram is
[provider-attempt-budget-lease-local-attempt-guards-after.mmd](../diagrams/provider-attempt-budget-lease-local-attempt-guards-after.mmd).
The delta is:

| Change | Before | After | Security consequence | Cost |
| --- | --- | --- | --- | --- |
| Preview admission | Post-provider marker in vulnerable revision | Atomic route lease before Gemini | One winner per interview | Existing DB write |
| Retry accounting | Logical-call charge | Charge before each helper attempt | Bounded daily budget reflects provider work | Existing counter/store operation |
| Diagnostics | Raw response prefix in vulnerable revision | Metadata-only event | Removes response-content log disclosure | Less debugging detail |
| Ownership | Each caller remembers controls | Same distributed helpers | Known paths protected; future drift remains | Inventory/test upkeep |

For performance, we expect neutral behavior relative to the current fixed route,
but we should measure p50/p95 with and without the quota store. Memory remains
bounded because no broker state is added. Reliability improves for stale and
failed claims, while metering still follows the existing fail-open policy on
store errors. Operability is mostly neutral, and migration is a test/metric
rollout with no data change. These are source-derived or hypothetical effects,
not measurements.

### Option 2: Central provider-attempt budget and lease broker

This option introduces a small owned module, providerAttemptBroker, with two
operations: acquireLease(scope, owner, ttl) for resource-level work and
admitAttempt(scope, correlation, budget) immediately before generateContent.
Both operations use atomic Prisma/KV records with expiry. The broker returns a
short-lived lease token; the caller must present it when persisting the preview.
Retry loops call admitAttempt again, so a timeout cannot hide additional work.
The broker emits structured metadata only.

The strongest case is control drift prevention. We can make direct Gemini calls
private to the broker module and enforce a repository search/test that rejects
new call sites. E-INT-001 becomes a property of acquireLease rather than a
route-specific sequence; E-GEM-001 becomes a property of admitAttempt; and
E-GEM-002's redaction is enforced at the common audit sink. The broker does not
grant authorization to images or books, so E-INT-002 still requires its own
early owner check.

The cost is a new choke point. Every provider attempt gains a store operation,
and an outage policy must decide whether to fail closed (preserve budget) or
degrade for non-billable development calls. A bounded local cache is unsafe for
security admission but may reduce metrics overhead. We should start with an
in-process module backed by the existing shared store and revisit isolation only
if provider traffic or team ownership demands it.

See
[provider-attempt-budget-lease-central-provider-broker-after.mmd](../diagrams/provider-attempt-budget-lease-central-provider-broker-after.mmd).
Its delta is:

| Change | Before | After | Security consequence | Cost |
| --- | --- | --- | --- | --- |
| Ownership | Route/helper conventions | One broker owns lease and attempt admission | New callers inherit the invariant | Central dependency |
| Budget key | Logical wrapper/day counter | Scope + attempt + day, atomically consumed | Retries cannot undercount | Store write per attempt |
| Retry | Recursive helper bypasses outer meter | Every retry re-enters broker | True provider-call bound | Small latency per retry |
| Logs | Caller-controlled strings | Broker metadata schema | Provider body excluded by construction | Less raw context |
| Failure | Late row update | Lease expiry + compare-and-store | Crashed workers cannot commit late | Lease cleanup work |

Security improves with high confidence from the source call graph, while
performance likely regresses by one store operation per attempt and must be
benchmarked. Memory should remain neutral to slightly better than scattered
maps; durable lease keys add bounded storage. Reliability improves for crashed
workers but depends on broker availability, so we need explicit fail-closed
semantics for paid calls. Operability gains a single dashboard and alert stream
at the cost of a new runbook. Migration requires a shadow counter, dual metrics,
and a feature flag; rollback routes temporarily return to Option 1.

## Comparison

| Dimension | Option 1 — local guards | Option 2 — central broker |
| --- | --- | --- |
| Security | Addresses known findings; future call-site drift remains | Makes admission a shared property; broker becomes high-value authority |
| Performance | Neutral against current fixed code (source-derived) | Likely extra store hop per attempt (hypothetical; benchmark required) |
| Memory | Neutral; existing bounded counters | Bounded lease/budget keys; measure cardinality |
| Reliability | Existing stale-lease and retry behavior | Better isolation, but broker outage policy is required |
| Operability | Low new burden, fragmented metrics | Central observability with new SLO/runbook work |
| Migration | Immediate, no schema change | Shadow then enforce; caller migration and rollback flag |

I would accept Option 1 as the immediate release gate. Option 2 becomes the
better investment when another provider caller is added, when a daily budget is
a contractual control, or when observed metrics show multiple independent
attempt counters. A new microservice should win only if broker isolation or
multi-application sharing is required; otherwise it adds failure modes without
improving the invariant.

## Recommendation

I recommend Option 2 after shipping Option 1's tests and metrics. The sequence
keeps the known fixes live while we prove broker parity. If p95 latency or store
availability cannot meet the agreed threshold, we should remain on Option 1 and
treat direct-call inventory as a release check. I would not remove local
authorization or claim predicates when the broker ships; they remain defense in
depth and protect non-provider sinks.

## Evidence Coverage And Residual Risk

| Evidence | Effect | Tactical fix during migration | Residual risk |
| --- | --- | --- | --- |
| E-INT-001 — Preview generation claim-after-provider race | addresses | Keep pre-provider previewGeneratedAt lease | Broker outage or stale lease policy can still deny/duplicate work if misconfigured |
| E-GEM-001 — Gemini retry quota undercount | addresses | Keep consumeGeminiQuota at attempt sink | Provider-side retries outside our client remain unmetered |
| E-GEM-002 — Gemini raw response logging | mitigates | Keep metadata-only logger | Other application logs could still include prompts if added later |
| E-INT-002 — Preview image pre-auth BLOB load | unaffected | Move owner check before BLOB select separately | Known interview ID can still cause bounded DB work until local fix |
| E-GEM-003 — LLM moderation prompt injection | unknown | Keep schema/moderation gates | Model-output policy remains a separate research item |

## Migration And Rollout

We should first freeze direct provider imports behind an internal lint/search rule.
In a shadow phase, the broker records decisions while existing helpers continue to
enforce; compare provider attempt counts, lease conflicts, and denial rates.
Then enable enforcement for preview, followed by public moderation and book/image
generation. Keep the existing preview lease columns and per-attempt quota during
the drain period. Roll back by disabling the broker flag, not by deleting lease
rows; stale broker keys can expire safely.

## Validation Plan

- Re-run the synchronized preview PoC and require one provider sequence and one
  persisted winner.
- Simulate timeout plus JSON parse retries and assert provider calls equal budget
  consumes.
- Inject broker/KV failures and verify the selected fail-closed policy for paid
  work.
- Assert malformed responses never occur in captured logs.
- Benchmark p50/p95 latency, provider-attempt throughput, peak RSS, and broker key
  cardinality against the current fixed baseline.
- Enumerate every generateContent call and require broker ownership in CI.

## Implementation Work Packages

1. Define lease and attempt records: scope, owner, correlation ID, expiry, status,
   and atomic consume/update semantics.
2. Implement providerAttemptBroker with structured metadata and no payload fields.
3. Migrate Gemini text/image helpers and preview route; preserve compare-on-lease
   persistence.
4. Add shadow metrics, dashboards, alert thresholds, and targeted concurrency
   tests.
5. Remove duplicate counters only after parity and rollback drills pass.

## Open Questions

- What p95 latency and daily-attempt budget are acceptable for paid generation?
- Should development calls fail open while production calls fail closed on broker
  store errors?
- Can existing KV/Prisma guarantees support the required atomic lease under
  regional failover?
