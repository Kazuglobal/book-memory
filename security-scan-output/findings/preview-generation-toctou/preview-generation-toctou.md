
# Preview generation TOCTOU duplicates paid Gemini work

## Executive Summary

The preview endpoint promises one free cover preview per completed interview, but the vulnerable implementation records the claim only after awaiting Gemini text and image generation. Concurrent requests from the same authenticated owner can observe an empty previewGeneratedAt, all invoke the provider, and only then race to persist one winner. Losing requests still consume provider quota, image retries, application work, and potentially billable Gemini usage. This is a remote, owner-authenticated resource-exhaustion and cost-amplification issue (CWE-367 and CWE-770), assessed as P2 with medium impact and high likelihood.

The affected implementation is route revision 4b07ce8. The current source fixes the invariant with an atomic pre-provider claim, a ten-minute stale-lease reclaim, and compare-and-clear cleanup on failure. I reviewed the vulnerable revision, current route, and helper call chain directly. The supplied post-fix validation record reports typecheck success and five targeted Vitest files (46 tests) passing; I did not make live Gemini or Supabase calls.

## Background

A completed interview is owned through an owner cookie derived from the row ownerTokenSalt. A same-origin POST accepts an allow-listed illustration style, checks an IP-based preview limiter, loads the interview and turns, verifies the owner, and asks generateCoverPreview for a PNG. The helper performs one text prompt request followed by image generation:

~~~ts
// src/lib/coverPreview.ts — generateCoverPreview
const imagePrompt = await generateText(buildCoverPreviewPrompt(turns, style));
const result = await generatePreviewImage(imagePrompt);
if (!result.success || !result.imageBytes) throw new Error(...);
return { bytes: result.imageBytes, contentType: "image/png" };
~~~

The intended invariant is that one interview can enter this expensive operation once. The database timestamp is the natural per-interview ownership record, but the vulnerable code uses it as a post-operation result marker instead of as a claim.

## Vulnerability Details

The vulnerable revision first checks the timestamp and returns only when it is already set:

~~~ts
// src/app/api/interviews/[interviewId]/preview/route.ts (4b07ce8)
if (interview.previewGeneratedAt) {
  return NextResponse.json({
    success: true,
    data: { alreadyGenerated: true, style: interview.previewStyle },
  });
}
~~~

It then performs the provider call before any conditional update:

~~~ts
const preview = await generateCoverPreview(turns, style);

const claimed = await prisma.interview.updateMany({
  where: { id: interviewId, previewGeneratedAt: null },
  data: {
    previewImage: Buffer.from(preview.bytes),
    previewStyle: style,
    previewGeneratedAt: new Date(),
  },
});
~~~

We can construct the race without any database anomaly. Let the row start at previewGeneratedAt = null. Requests R1 and R2 both pass owner and completed checks and both read that null value. They each suspend inside generateCoverPreview; each text request then image request (including image-helper retries) has already happened before either reaches updateMany. One update changes the row and returns count 1. The other returns count 0 and reports alreadyGenerated, but the external work is irreversible.

The IP limiter allows five attempts per source IP in its ten-minute window and is not keyed to an interview, so it limits a burst but does not close this per-row window. Multiple source IPs can replay the owner's bearer cookie.

The current fix moves the state transition ahead of Gemini:

~~~ts
const claimAt = new Date();
const claim = await prisma.interview.updateMany({
  where: {
    id: interviewId,
    OR: [
      { previewGeneratedAt: null },
      { previewGeneratedAt: { lt: staleClaimBefore }, previewImage: null },
    ],
  },
  data: { previewGeneratedAt: claimAt },
});
if (claim.count === 0) return conflictWhileGenerating();

const preview = await generateCoverPreview(turns, style);
const stored = await prisma.interview.updateMany({
  where: { id: interviewId, previewGeneratedAt: claimAt, previewImage: null },
  data: { previewImage: Buffer.from(preview.bytes), previewStyle: style },
});
~~~

The compare-on-claimAt predicates prevent a late worker overwriting a newer claimant. Failed generation clears only its own lease. A crashed worker is recoverable after ten minutes, while concurrent callers receive HTTP 409 instead of entering Gemini.

## Exploitability Analysis

We first need a valid owner cookie and a completed interview; this is not an unauthenticated cross-user primitive. The attacker can be the legitimate owner running several tabs, a script, or a compromised browser session. Synchronizing five POSTs behind one barrier is enough to make the interleaving deterministic: all requests pass the limiter and read the same null timestamp before releasing provider calls. Each request consumes one prompt generation and one image generation, with image retries multiplying provider-side work. The database write remains single-winner, so the visible symptom is a burst of Gemini traffic and quota/cost consumption rather than multiple stored images.

A second route uses several egress IPs while replaying the same owner cookie. This does not bypass owner checks, but removes the only route-local burst bound and lets an owner or stolen session repeat the race. A configured daily Gemini quota can cap aggregate spend; when unset, the quota guard does not provide a strong per-interview limit. We should treat that quota as a backstop, not as a lock around this interview. Provider latency increases overlap, so normal jitter is usually sufficient, and a local barrier makes it reliable in a test harness.

The tempting alternative—sending different styles and hoping to obtain multiple stored previews—does not work: the post-generation conditional update still lets only one row update succeed. An unauthenticated caller is stopped by owner verification. Those constraints keep impact at resource exhaustion and avoidable external spend, but they do not restore the one-operation invariant.

## Proof of Concept

The bundled poc/race-poc.mjs is a safe, provider-free model of the vulnerable interleaving. It creates five concurrent requests, pauses each at the simulated Gemini call, then releases them together. The script records that all five provider calls occur while only one database update wins; fixed mode claims before the pause and records one provider call.

From the report directory:

~~~sh
cd poc
node race-poc.mjs
~~~

Representative output:

~~~text
vulnerable: requests=5 providerCalls=5 persistedWinners=1
fixed:      requests=5 providerCalls=1 persistedWinners=1
~~~

The PoC has no network access, does not contact Gemini or Supabase, and mutates only in-memory state. It is suitable for CI or a disposable local checkout.

## Remediation

The invariant must be explicit: a request must atomically own the interview before entering any billable or rate-sensitive provider call, and only that owner may commit the result. A nullable timestamp can act as a lease if claim, stale-reclaim, success commit, and failure cleanup all compare the same claim token. The current implementation follows that pattern. Keep the conditional success update and clear a failed lease only when both timestamp and image are still in the claimant state.

We can encode the invariant in regression tests. Coverage should include (1) two concurrent POSTs with one mocked provider gate, asserting one provider invocation and one 409 response, (2) stale lease reclamation, (3) failure cleanup that permits a retry, and (4) a late worker that cannot overwrite a newer claim. The existing focused suite covers single-generation, existing-preview, failure, ownership, status, and limiter paths; the post-fix validation record reports five files and 46 tests passing. A per-interview distributed lock or provider-side idempotency key would further reduce dependence on lease timing, and the rate limiter should remain defense in depth rather than the correctness mechanism.

## Summary

The bug is a classic check-then-act race around an expensive asynchronous side effect. Owner authentication and a final conditional database update protect confidentiality and storage uniqueness, but not the external Gemini operation. We demonstrated a deterministic five-request interleaving in which every request pays provider cost while one row is saved. Claiming before Gemini, reclaiming only stale leases, and committing with the claim token restores the intended one-preview boundary.

We can use this pattern as a variant-analysis query. Future review should search for routes that call Gemini, image providers, payment APIs, or storage uploads before establishing an atomic per-resource claim. I reviewed source and fix directly; no live-provider run was authorized or performed, so real billing magnitude remains deployment dependent.
