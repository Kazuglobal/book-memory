# Gemini retry quota undercount in public comment moderation

## Executive Summary

The Gemini daily-call guard is charged once for a logical text operation, but that
operation can make several provider requests. In scanned revision
a7edd3683c2cf71c3389633f60868015b3f93240, generateTextWithJson calls
consumeGeminiQuota before entering its retrying JSON helper. The helper can
perform three JSON attempts, and each attempt can perform an initial provider
request plus one timeout retry. A single moderation request can therefore make
six Gemini provider calls while consuming one daily quota unit.

The path is reachable without an account through POST
/api/share/[uuid]/comments. A caller supplies a valid public-share UUID and a
comment of at most 160 characters. The route applies a five-request per
ten-minute per-client-key limiter, then calls moderateShareComment, which uses
the affected JSON helper. An attacker who can submit comments from several
client keys, or who waits for the window, can make provider usage exceed the
configured GEMINI_DAILY_CALL_LIMIT by the retry factor. This is resource
accounting and spend/quota exhaustion (CWE-770/CWE-400), validated as Low, P3.
It does not disclose Gemini responses or bypass comment moderation.

I reviewed the vulnerable revision and the working-tree fix directly. I ran the
targeted Gemini timeout/JSON tests and typecheck (46 tests passed); I did not make
live Gemini requests, so the six-call sequence below is a deterministic local
simulation rather than a provider-cost measurement.

## Background

The application moderates comments before persisting them to a shared public
book. The route validates same-origin requests, UUID shape, and the
CommentRequestSchema, then checks checkShareCommentRateLimit and loads the public
share before moderation:

~~~ts
// src/app/api/share/[uuid]/comments/route.ts (lines 42-64)
const rateLimit = await checkShareCommentRateLimit(getClientKey(request));
if (!rateLimit.allowed) {
  return NextResponse.json({ success: false, error: "..." }, { status: 429 });
}
const publicShare = await findPublicShareBook(uuid);
if (!publicShare.ok) { /* 404/403/410 */ }

let moderation: { allowed: boolean };
try {
  moderation = await moderateShareComment(parsed.data.body);
} catch (error) {
  return NextResponse.json({ success: false, error: "..." }, { status: 503 });
}
~~~

The limiter is five calls in a ten-minute window for the share:comment scope.
It is useful request throttling, but it is not a provider-call budget: one
accepted request can fan out into several external calls.

moderateShareComment builds a moderation prompt, invokes generateTextWithJson,
and validates the result with CommentModerationSchema:

~~~ts
// src/lib/geminiText.ts (lines 125-140)
export async function moderateShareComment(comment: string) {
  const raw = await generateTextWithJson<unknown>(
    buildCommentModerationPrompt(comment)
  );
  const parsed = CommentModerationSchema.safeParse(raw);
  if (!parsed.success) throw new Error("Invalid comment moderation ...");
  return parsed.data;
}
~~~

The Gemini quota service maintains either an in-memory UTC-day counter or an
atomic Upstash-compatible counter. A configured positive
GEMINI_DAILY_CALL_LIMIT rejects once the counter exceeds the limit; when the
limit is unset or zero, the guard is disabled. Store errors intentionally fail
open for metering availability.

## Vulnerability Details

### The quota is attached to the logical operation

In the vulnerable revision, both public text APIs charge before entering their
helpers:

~~~ts
// vulnerable src/lib/geminiClient.ts (revision a7edd36)
export async function generateTextWithJson<T>(prompt: string): Promise<T> {
  await consumeGeminiQuota();       // one unit here
  const ai = getClient();
  return requestJsonFromGemini<T>(ai, prompt);
}
~~~

The helper has two independent retry dimensions:

~~~ts
// src/lib/geminiClient.ts (lines 39-70, 95-117)
async function requestTextFromGemini(..., attempt = 1) {
  try {
    const response = await ai.models.generateContent({ ... });
    ...
  } catch (error) {
    if (isTimeoutAbortError(error) && attempt <= MAX_TIMEOUT_RETRIES) {
      return requestTextFromGemini(ai, prompt, config, attempt + 1);
    }
    throw error;
  }
}

async function requestJsonFromGemini<T>(..., attempt = 1) {
  const text = await requestTextFromGemini(ai, prompt, {
    responseMimeType: "application/json",
  });
  try {
    return JSON.parse(stripJsonCodeFence(text)) as T;
  } catch {
    if (attempt > MAX_JSON_PARSE_RETRIES) throw new Error("...JSON...");
    await delay(...);
    return requestJsonFromGemini<T>(ai, prompt, attempt + 1);
  }
}
~~~

With MAX_TIMEOUT_RETRIES equal to 1 and MAX_JSON_PARSE_RETRIES equal to 2, the
maximum is:

| JSON attempt | provider attempts |
| --- | ---: |
| 1 | 2 (initial plus timeout retry) |
| 2 | 2 (initial plus timeout retry) |
| 3 | 2 (initial plus timeout retry) |
| one logical moderation call | 6 |

The quota counter advances only at the outer function. If the first provider
response times out and the retry also returns malformed JSON, control reaches
the JSON retry without returning to generateTextWithJson; all subsequent
provider calls are invisible to consumeGeminiQuota. The shared-store INCR
therefore records 1 although Gemini has handled up to 6 requests.

The same accounting error affects generateText timeout retries and other text
callers, but the public comment endpoint is a clean unauthenticated trigger for
this finding. A valid public UUID and same-origin request are sufficient; no
owner cookie is checked.

### Fixed invariant

The working-tree fix moves the quota call into the single-provider-attempt
helper and removes the two outer calls:

~~~ts
// fixed src/lib/geminiClient.ts (lines 45-56, 73-76, 120-123)
try {
  // Count every provider attempt, including timeout and JSON-parse retries.
  await consumeGeminiQuota();
  const response = await ai.models.generateContent({ ... });
  ...
}

export async function generateTextWithJson<T>(prompt: string): Promise<T> {
  const ai = getClient();
  return requestJsonFromGemini<T>(ai, prompt);
}
~~~

Now each recursive invocation consumes one unit immediately before its
generateContent call. A quota rejection also happens before the next provider
request, so the counter and provider-attempt budget share the same unit.

## Exploitability Analysis

The strongest practical route is quota amplification, not data theft. We first
obtain or observe a public share UUID and submit syntactically valid comments.
The request passes same-origin and schema checks, then reaches moderation. Each
request is limited to five per ten minutes per client key, but the key is a
request-source key rather than the Gemini quota key. Several sources can create
accepted requests against the same public book, and one source can continue after
each window. The attacker does not need the model to approve a comment: a
timeout or malformed model response still causes provider calls and the route
returns 503 after moderation fails.

A six-call sequence is provider-dependent. The caller controls comment text and
can probe prompts that increase model work, but cannot force Gemini to timeout or
emit invalid JSON with certainty. Transient provider slowness is enough to
exercise the timeout branch, and malformed responses are already handled by the
retry policy. The deterministic finding is therefore undercounting attempted
calls; exact dollar impact is deployment- and provider-dependent.

The daily limit is optional (unset or zero disables it), and quota-store errors
fail open. Those settings do not create a new bypass of an active limit; they
mean an operator has no effective guard during that period. With a small
configured limit, the six-to-one ratio lets external usage outrun the operator
expectation and consume the allowance earlier than the counter predicts.
Existing request throttling and the need for a public UUID constrain availability
impact, which is why this remains Low/P3 rather than an authorization issue.

## Proof of Concept

The bundled local probe models the exact retry state machine with no network
access, credentials, or live target. It feeds timeout and malformed-JSON outcomes
for three JSON attempts and compares vulnerable outer accounting with fixed
per-provider accounting.

From the report directory:

~~~sh
cd poc
node quota-retry-undercount.mjs
~~~

Representative output:

~~~text
[+] logical moderation operation: 1
[+] simulated provider attempts: 6
[+] vulnerable quota units: 1
[+] fixed quota units: 6
[+] undercount factor: 6x
~~~

The probe is safe to rerun and changes no application or provider state. It is a
state-machine demonstration, not a claim that a live Gemini account was charged
six times during this review.

## Remediation

The invariant is that one quota unit represents one attempted provider call,
including retries. Keep the quota operation adjacent to the provider invocation,
as in the working-tree fix, and do not add an outer logical-operation charge.
Add regression tests combining both retry dimensions: a timeout followed by
malformed JSON for each of three JSON attempts must result in six
consumeGeminiQuota calls and six generateContent calls. Also test that a quota
rejection on attempt four prevents the fourth provider call, and retain a
separate test for the image retry loop.

For additional defense, expose metrics for logical operations, provider
attempts, quota rejections, and store-fail-open events. Consider making metering
fail closed when an operator explicitly requires a hard spend cap; the current
fail-open choice is operationally convenient but cannot enforce a cap during a
store outage. Keep the route-level per-client limiter because it reduces request
fan-out after accounting is corrected.

## Summary

The bug was a misplaced quota charge: retries were implemented below the charge
boundary, so one public moderation request could consume six provider calls while
the shared daily counter advanced once. The current per-attempt placement
restores the accounting invariant and preserves timeout and JSON retry behavior.
I validated the source transition and local regression suite but did not contact
Gemini. Future variant analysis should search for any wrapper that charges
before a retrying provider helper, and operators should monitor the ratio of
provider attempts to logical moderation requests.
