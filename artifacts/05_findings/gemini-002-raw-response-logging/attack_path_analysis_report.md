# Attack path analysis

1. A user-controlled interview answer, title/page text, or comment is interpolated by a prompt builder in src/lib/prompts.ts.
2. src/lib/geminiText.ts calls generateTextWithJson; Gemini returns malformed, echoed, or refusal text.
3. requestJsonFromGemini catches JSON.parse failure and (in the vulnerable revision) emits text.slice(0, 500) through console.error.
4. Runtime logging forwards the line to an operator-visible or centralized collector.
5. A log reader recovers private prompt-derived text or attacker-chosen canaries.

Constraints: output bytes are provider-dependent; the prefix is bounded; log access is a separate privilege; no browser/database sink was identified. Retries can repeat the leak up to three times. The current fix retains only parse metadata and response length.
