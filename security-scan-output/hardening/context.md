# Hardening analysis context

## Analysis identity

- Analysis ID: hardening_final
- Scan: snapshot_20260714T142500+0900 (completed/sealed 2026-07-15)
- Target: omoide-ehon
- Scan manifest SHA-256: c8bca9e75704a623e9566333b4f9b744390e3b6cf3e54adbbdfb3e594b4ef2ee
- Findings SHA-256: 547aacd76bf45c296c600e3480a9f19cb1a57eb25cb8040b3d42c6fbf70086ff
- Coverage SHA-256: 4ec7684c5951c531fe54ca9c4b23f5d4b65f31c80aa8ca570a8ddfcd1e406747
- Snapshot digest recorded by manifest: codex-security-snapshot/v1:sha256:0000000000000000000000000000000000000000000000000000000000000000
- Repository source identity in threat model: codex-security-snapshot/v1:sha256:f4cc6304def50461f051ba861a598cd1763642cdd59c22cc74e40af9e07b271e
- Source drift: unknown. The manifest omits a target revision and records a placeholder snapshot digest; current source was inspected separately.
- Integrity note: the manifest records findings.json SHA-256 6914e386066ceda88d4d526f06c65194b184f9ea125892e5e053e998175e8069, while the file currently hashes to 547aacd76bf45c296c600e3480a9f19cb1a57eb25cb8040b3d42c6fbf70086ff; hardening treats the present files as evidence and does not claim sealed hash parity.

This document is working context and may reference the local source root. Reader-facing
proposals use repository-relative paths only.

## Evidence registry

| ID | Reader-facing title | Status | What it establishes |
| --- | --- | --- | --- |
| E-INT-001 | Preview generation claim-after-provider race | reportable, fixed in current route | Vulnerable revision allowed concurrent owner requests to invoke Gemini before the one-preview DB claim; current route claims before Gemini and clears stale/failed leases. |
| E-GEM-001 | Gemini retry quota undercount | reportable, fixed in current helper | A logical text operation could fan out to timeout/JSON retries while charging one quota unit; current helper charges immediately before each provider attempt. |
| E-GEM-002 | Gemini raw response logging | reportable, fixed in current helper | Parse failures previously copied provider response content into logs; current code retains metadata/length only. |
| E-REC-001 | Recovery token replay | reportable, not structurally consumed | HMAC recovery tokens carry expiry but no one-time state; each GET can mint 180-day owner cookies during the 30-minute window. |
| E-INT-002 | Preview image pre-auth BLOB load | suppressed from canonical report | Interview preview image route materializes the image BLOB before owner verification; an ID holder can cause resource use without disclosure. |
| E-OWN-001 | Book owner cookie expiry | suppressed candidate | Server verification accepts a deterministic owner token after browser Max-Age because the signed value has no server-side time claim. |
| E-OWN-002 | Interview owner cookie expiry | suppressed candidate | Interview owner cookie has the same browser-only expiry property for a 30-day Max-Age. |
| E-OWN-003 | Shelf owner cookie expiry | suppressed candidate | Shelf owner cookie has deterministic HMAC verification beyond its 180-day browser Max-Age. |
| E-REC-ENUM | Recovery email response discrepancy | suppressed | POST intentionally returns a uniform response; no independent enumeration primitive survived validation. |
| E-GEM-003 | LLM moderation prompt injection | deferred follow-up | No live adversarial model reproduction; retain as follow-up integrity work rather than assert an architecture fix here. |
| E-NOISSUE | Payment/cron/configuration/access-control closures | no issue found/suppressed | Full-file reviews closed canonical URL, cron bearer, payment claim, webhook, storage traversal, and private-route BOLA/CSRF hypotheses. |

Canonical writeups are under findings/<slug>/*.md; detailed receipts are under
artifacts/05_findings/<candidate>/ and the discovery worker reports.

## Source surfaces inspected

- src/app/api/interviews/[interviewId]/preview/route.ts: owner check, preview lease, Gemini call, compare-and-store.
- src/lib/geminiClient.ts, src/lib/geminiText.ts, src/lib/geminiImage.ts, src/lib/geminiQuota.ts: provider attempt/retry/quota/logging boundaries.
- src/app/api/books/recover/route.ts, src/lib/bookRecovery.ts, src/lib/bookOwnership.ts, src/lib/interviewOwnership.ts, src/lib/shelfOwnership.ts: bearer issuance, expiry, and authorization sinks.
- Threat model and coverage identify browser, Next.js, Prisma, Gemini, Stripe, object storage, and proxy boundaries; production requires shared rate limiting and external storage.

## Design assumptions and constraints

- Balanced profile; no measured latency, memory, or provider-cost budget was supplied.
- Existing tactical fixes remain necessary during migration.
- A central broker may be an in-process module backed by the existing Prisma/KV stores; a new service is not assumed.
- No source edits are made by this analysis. Recommendations are designs for review only.
