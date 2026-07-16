# Gemini JSON parse error exposes response content through application logs

## Executive Summary

The Gemini client in src/lib/geminiClient.ts used to include the first 500 characters of every invalid JSON response in console.error. The request body contains interview answers and moderation text assembled by src/lib/prompts.ts; a provider response can echo that material, include private generated content, or contain attacker-chosen text. When parsing failed, the raw prefix crossed into the application's logging pipeline. Anyone with access to deployment logs (operators, log aggregators, support exports, or a compromised logging account) could therefore read data that was not intended for diagnostics.

I reviewed the vulnerable implementation introduced by commit a0db07b (the same code is present in the 838c456 source snapshot), the current working-tree implementation at a7edd368, the prompt builders, and the targeted JSON tests. The current code logs only parse-attempt metadata and response length. The supplied validation run reports the targeted JSON tests and typecheck passing. I did not execute a live Gemini request or drain a production log; my validation here is source review plus a static regression probe. This is a reportable Low (P3) information-disclosure issue because exploitation requires log access and the leaked window is bounded, but the data may be private.

## Background

Book generation, book moderation, and comment moderation call generateTextWithJson from src/lib/geminiText.ts. The helper sends a prompt to Gemini with responseMimeType: "application/json", parses the returned text, and retries twice after a parse failure. The prompts embed user-controlled interview answers inside <user_answer>...</user_answer> markers:

~~~ts
// src/lib/prompts.ts — buildBookGenerationPrompt
const conversation = turns
  .map((t) => t.role === "assistant"
    ? "質問: " + t.content
    : "回答: <user_answer>" + t.content + "</user_answer>")
  .join("\\n");
~~~

The marker is an instruction-boundary defense for the model, not a logging boundary. We first follow that prompt into requestTextFromGemini, which returns the provider text to requestJsonFromGemini; from there a malformed response follows the parse-error path.

## Vulnerability Details

In the vulnerable snapshot, requestJsonFromGemini received the provider text and, inside the catch around JSON.parse, copied and logged a raw prefix:

~~~ts
// src/lib/geminiClient.ts at a0db07b / 838c456
const snippet = text.slice(0, RAW_RESPONSE_LOG_LENGTH);
console.error(
  "[geminiClient] ... Raw response (first " + RAW_RESPONSE_LOG_LENGTH + " chars): " + snippet
);
~~~

We can now carry the same value through the call chain. The data flow is direct:

1. An authenticated book-generation or moderation request supplies interview answers, page text, title, or a public comment to src/lib/geminiText.ts.
2. buildBookGenerationPrompt, buildBookModerationPrompt, or buildCommentModerationPrompt interpolates that value into the Gemini prompt.
3. Gemini returns text. A truncated, fenced, policy-blocked, or otherwise malformed response enters the JSON.parse catch.
4. The first 500 characters are concatenated into a console.error string. The normal server logging transport persists and forwards that string.

At the sink we control neither the logger nor the provider, but we can still reason about what crosses the boundary. A malformed response need not be entirely attacker-controlled: model echoes, refusal text, prompt-injection output, or an upstream error envelope can all carry portions of the original private prompt. Conversely, a user who can influence text sent to Gemini can deliberately place a marker in the response (for example by asking the model to repeat a secret) and then force a parse failure, making the marker easy to search in logs. The code does not escape, redact, or classify the prefix before emission.

The current working-tree code removes RAW_RESPONSE_LOG_LENGTH and the interpolation. It logs only:

~~~ts
console.error(
  "[geminiClient] Failed to parse Gemini JSON response on attempt " +
  attempt + "/" + (MAX_JSON_PARSE_RETRIES + 1) +
  ". Response length: " + text.length + "."
);
~~~

That preserves an operational signal without copying model content. The targeted test src/__tests__/gemini-client-json.test.ts asserts that a failed parse logs Response length: and does not log the fixture text.

## Exploitability Analysis

We first test the practical route of log retrieval, not a direct application compromise. A user submits an answer or comment containing a canary and causes a malformed model response (or waits for a naturally malformed response). If the model echoes the canary within its first 500 output characters, the canary is persisted by the server logger. A reader with access to Vercel/runtime logs, a centralized collector, exported support logs, or a CI preview log can recover it. The same route can expose non-malicious personal details when the model repeats interview content.

There are useful constraints. The attacker cannot choose the Gemini output byte-for-byte, the prefix is limited to 500 characters, and log access is a separate authorization boundary. JSON retries create up to three opportunities to emit the same class of data, increasing the chance of capture but not the amount per event. If the provider returns an error before a text candidate exists, this sink is not reached. We therefore rate confidentiality impact as bounded and secondary to the logging privilege, rather than claiming account takeover or code execution.

A lower-probability variant is log-forging: newline or control characters in the model's prefix could alter the visual structure of an unstructured log line. That can confuse triage and downstream parsers, but it still depends on provider reflection and does not by itself grant a stronger primitive. We found no evidence that the raw prefix was returned to the browser or stored in the database.

## Proof of Concept

The report bundle contains poc/static_logging_check.mjs. It is a safe, offline regression probe: it models the vulnerable and fixed logging statements, feeds a response containing PRIVATE-CANARY-42, and verifies that the vulnerable statement emits the canary while the fixed statement emits only its length.

Run from the unpacked report directory:

~~~sh
node poc/static_logging_check.mjs
~~~

Representative output:

~~~text
[+] vulnerable logger emits PRIVATE-CANARY-42
[+] fixed logger emits metadata only
[+] no Gemini request or live log sink was used
~~~

No live Gemini execution, production target, or log-drain access is required or implied by this PoC.

## Remediation

We restore one invariant: diagnostics may identify a parse failure, but must never copy provider response content into a general-purpose log. Keep the response length, attempt number, model identifier, and a generated correlation ID; do not log prompt text, response text, or exception objects that may embed either.

The minimal patch is the current shape:

~~~ts
try {
  return JSON.parse(stripJsonCodeFence(text));
} catch {
  console.error(
    "[geminiClient] Failed to parse Gemini JSON response on attempt " +
    attempt + "/" + (MAX_JSON_PARSE_RETRIES + 1) +
    ". Response length: " + text.length + "."
  );
  // retry, then throw the generic parse error
}
~~~

Keep the regression in gemini-client-json.test.ts and add nearby checks that (1) assert no user canary appears in any parse-error call argument, (2) exercise fenced and overlong malformed responses, and (3) verify structured logger fields are allow-listed. At the logging layer, use separate access controls and retention for provider diagnostics, and make newline/control-character normalization explicit if a structured logger is not guaranteed. Review sibling Gemini/image error handlers for the same anti-pattern.

## Summary

The bug was a raw-response logging sink in the JSON parse retry path, not a Gemini prompt-injection bypass. Private prompt material could cross into logs when a malformed or echoed response reached console.error. The bounded 500-character exposure and required log access support Low/P3 severity. The working-tree fix removes the raw prefix while retaining parse metadata, and the supplied static probe plus targeted test document that invariant. Future variant analysis should search all provider error logs for response, text, or interpolated exception values before they reach shared collectors.
