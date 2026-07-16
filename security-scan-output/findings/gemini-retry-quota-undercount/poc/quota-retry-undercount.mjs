#!/usr/bin/env node
// Safe local model of Gemini retry/quota accounting. No network or credentials.
const MAX_TIMEOUT_RETRIES = 1;
const MAX_JSON_PARSE_RETRIES = 2;

const outcomes = [
  "timeout", "malformed-json",
  "timeout", "malformed-json",
  "timeout", "malformed-json",
];

function runModel() {
  let providerAttempts = 0;
  let fixedQuotaUnits = 0;

  function requestText() {
    let timeoutAttempt = 1;
    while (true) {
      providerAttempts += 1;
      fixedQuotaUnits += 1;
      const outcome = outcomes[providerAttempts - 1];
      if (outcome === "timeout" && timeoutAttempt <= MAX_TIMEOUT_RETRIES) {
        timeoutAttempt += 1;
        continue;
      }
      return outcome;
    }
  }

  let jsonAttempt = 1;
  while (true) {
    const text = requestText();
    if (text === "valid-json") break;
    if (jsonAttempt > MAX_JSON_PARSE_RETRIES) break;
    jsonAttempt += 1;
  }

  const vulnerableQuotaUnits = 1;
  if (providerAttempts !== 6 || fixedQuotaUnits !== 6) {
    throw new Error("unexpected model: provider=" + providerAttempts +
      ", fixed=" + fixedQuotaUnits);
  }
  return { providerAttempts, vulnerableQuotaUnits, fixedQuotaUnits };
}

const result = runModel();
console.log("[+] logical moderation operation: 1");
console.log("[+] simulated provider attempts: " + result.providerAttempts);
console.log("[+] vulnerable quota units: " + result.vulnerableQuotaUnits);
console.log("[+] fixed quota units: " + result.fixedQuotaUnits);
console.log("[+] undercount factor: " +
  (result.providerAttempts / result.vulnerableQuotaUnits) + "x");
