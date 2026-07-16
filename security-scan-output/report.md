# Security Review: omoide-ehon

## Scope

The scan reviewed the canonical include paths and exclusions listed below.

- Scan mode: scoped_path
- Target kind: git_worktree
- Target ID: omoide-ehon
- Snapshot digest: codex-security-snapshot/v1:sha256:0000000000000000000000000000000000000000000000000000000000000000
- Inventory strategy: scoped_path_standard_work_ledger
- Included paths: .
- Excluded paths: node_modules/, .next/
- Runtime or test status: not recorded

### Scan Summary

| Field | Value |
| --- | --- |
| Reportable DSS findings | 4 |
| Report instances | 4 |
| Report severity mix | medium: 1, low: 3 |
| Report confidence mix | high: 4 |
| Coverage | complete |
| Validation mode | not recorded |

Canonical artifacts: `scan-manifest.json`, `findings.json`, and `coverage.json`. This report is a deterministic projection of those files.

## Threat Model

No explicit canonical threat-model summary was recorded.

## Findings

| Findings | Reports | Severity | Confidence | Detailed write-up |
| --- | --- | --- | --- | --- |
| Preview generation performs billable Gemini work before the one-preview claim | [occ_f738b2ccee3c79a2b5502b81](#finding-1) | medium | high | [Open occ_f738b2ccee3c79a2b5502b81](findings/preview-generation-toctou/preview-generation-toctou.md) |
| Gemini retry attempts bypass the daily call meter | [occ_15c52d7284390249c8a4f80d](#finding-2) | low | high | [Open occ_15c52d7284390249c8a4f80d](findings/gemini-retry-quota-undercount/gemini-retry-quota-undercount.md) |
| Malformed Gemini responses can copy sensitive content into logs | [occ_173ab78934705664dc4d0fc1](#finding-3) | low | high | [Open occ_173ab78934705664dc4d0fc1](findings/gemini-raw-response-logging/gemini-raw-response-logging.md) |
| Recovery links can be replayed to mint owner cookies repeatedly | [occ_945ef8acd4f3f5c034c79d06](#finding-4) | low | high | [Open occ_945ef8acd4f3f5c034c79d06](findings/recovery-token-replay/recovery-token-replay.md) |

### Confidence Scale

| Label | Meaning |
| --- | --- |
| high | Direct evidence supports the finding with no material unresolved blocker. |
| medium | Evidence supports a plausible issue, but material runtime or reachability proof remains. |
| low | Evidence is incomplete and the item is retained only for explicit follow-up. |

<a id="finding-1"></a>

### [1] Preview generation performs billable Gemini work before the one-preview claim

| Field | Value |
| --- | --- |
| Severity | medium |
| Confidence | high |
| Confidence rationale | The vulnerable interleaving is deterministic from source and existing tests; no live Gemini call was needed. |
| Category | TOCTOU resource exhaustion |
| CWE | CWE-367, CWE-770 |
| Affected lines | src/app/api/interviews/\[interviewId\]/preview/route.ts:89-122, src/lib/coverPreview.ts:18-19 |

#### Summary

See the [detailed technical write-up](findings/preview-generation-toctou/preview-generation-toctou.md).

#### Validation

See the [detailed technical write-up](findings/preview-generation-toctou/preview-generation-toctou.md).

#### Dataflow

See the [detailed technical write-up](findings/preview-generation-toctou/preview-generation-toctou.md).

#### Reachability

See the [detailed technical write-up](findings/preview-generation-toctou/preview-generation-toctou.md).

#### Severity

See the [detailed technical write-up](findings/preview-generation-toctou/preview-generation-toctou.md).

#### Remediation

See the [detailed technical write-up](findings/preview-generation-toctou/preview-generation-toctou.md).

<a id="finding-2"></a>

### [2] Gemini retry attempts bypass the daily call meter

| Field | Value |
| --- | --- |
| Severity | low |
| Confidence | high |
| Confidence rationale | Checked-in timeout and JSON retry tests establish the provider-call fan-out; the fixed implementation meters each attempt. |
| Category | Quota accounting bypass |
| CWE | CWE-770, CWE-400 |
| Affected lines | src/lib/geminiClient.ts:46-65, src/lib/geminiClient.ts:120-123 |

#### Summary

See the [detailed technical write-up](findings/gemini-retry-quota-undercount/gemini-retry-quota-undercount.md).

#### Validation

See the [detailed technical write-up](findings/gemini-retry-quota-undercount/gemini-retry-quota-undercount.md).

#### Dataflow

See the [detailed technical write-up](findings/gemini-retry-quota-undercount/gemini-retry-quota-undercount.md).

#### Reachability

See the [detailed technical write-up](findings/gemini-retry-quota-undercount/gemini-retry-quota-undercount.md).

#### Severity

See the [detailed technical write-up](findings/gemini-retry-quota-undercount/gemini-retry-quota-undercount.md).

#### Remediation

See the [detailed technical write-up](findings/gemini-retry-quota-undercount/gemini-retry-quota-undercount.md).

<a id="finding-3"></a>

### [3] Malformed Gemini responses can copy sensitive content into logs

| Field | Value |
| --- | --- |
| Severity | low |
| Confidence | high |
| Confidence rationale | The vulnerable log interpolation is directly covered by a checked-in test; the working tree now logs only response length metadata. |
| Category | Sensitive information in logs |
| CWE | CWE-532 |
| Affected lines | src/lib/geminiClient.ts:103-109, src/lib/prompts.ts:58-72 |

#### Summary

See the [detailed technical write-up](findings/gemini-raw-response-logging/gemini-raw-response-logging.md).

#### Validation

See the [detailed technical write-up](findings/gemini-raw-response-logging/gemini-raw-response-logging.md).

#### Dataflow

See the [detailed technical write-up](findings/gemini-raw-response-logging/gemini-raw-response-logging.md).

#### Reachability

See the [detailed technical write-up](findings/gemini-raw-response-logging/gemini-raw-response-logging.md).

#### Severity

See the [detailed technical write-up](findings/gemini-raw-response-logging/gemini-raw-response-logging.md).

#### Remediation

See the [detailed technical write-up](findings/gemini-raw-response-logging/gemini-raw-response-logging.md).

<a id="finding-4"></a>

### [4] Recovery links can be replayed to mint owner cookies repeatedly

| Field | Value |
| --- | --- |
| Severity | low |
| Confidence | high |
| Confidence rationale | Stateless verification and repeated cookie issuance are directly shown by source and an offline replay probe. |
| Category | Authentication token replay |
| CWE | CWE-294, CWE-613 |
| Affected lines | src/lib/bookRecovery.ts:64-103, src/app/api/books/recover/route.ts:112-133 |

#### Summary

See the [detailed technical write-up](findings/recovery-token-replay/recovery-token-replay.md).

#### Validation

See the [detailed technical write-up](findings/recovery-token-replay/recovery-token-replay.md).

#### Dataflow

See the [detailed technical write-up](findings/recovery-token-replay/recovery-token-replay.md).

#### Reachability

See the [detailed technical write-up](findings/recovery-token-replay/recovery-token-replay.md).

#### Severity

See the [detailed technical write-up](findings/recovery-token-replay/recovery-token-replay.md).

#### Remediation

See the [detailed technical write-up](findings/recovery-token-replay/recovery-token-replay.md).

## Structural Hardening

The scan also produced derived, unsealed design guidance based on the complete finding collection. These proposals describe options and tradeoffs; they do not indicate that any finding has been remediated.

[Open the structural hardening portfolio](hardening/hardening.md)

## Reviewed Surfaces

| Surface | Risk Area | Outcome | Notes |
| --- | --- | --- | --- |
| Book and ownership routes | not recorded | Reported | No additional canonical notes were recorded. |
| Payment and webhook routes | not recorded | Reported | No additional canonical notes were recorded. |
| Ownership and session helpers | not recorded | Reported | No additional canonical notes were recorded. |
| Configuration and cron routes | not recorded | No issue found | No additional canonical notes were recorded. |
| Interview and preview routes | not recorded | Reported | No additional canonical notes were recorded. |
| Shelf and pack routes | not recorded | Reported | No additional canonical notes were recorded. |
| Preview image pre-authentication BLOB load | not recorded | Rejected | No additional canonical notes were recorded. |
| Server-side ownership-cookie expiry | not recorded | Rejected | No additional canonical notes were recorded. |
| Pending pack deletion/payment race | not recorded | Rejected | No additional canonical notes were recorded. |
| Recovery email response discrepancy | not recorded | Rejected | No additional canonical notes were recorded. |
| LLM moderation prompt injection | not recorded | Needs follow-up | No additional canonical notes were recorded. |
| Preview generation TOCTOU | not recorded | Reported | No additional canonical notes were recorded. |
| Recovery token replay | not recorded | Reported | No additional canonical notes were recorded. |
| Gemini retry quota accounting | not recorded | Reported | No additional canonical notes were recorded. |
| Gemini raw response logging | not recorded | Reported | No additional canonical notes were recorded. |
