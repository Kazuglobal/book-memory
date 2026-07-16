const canary = "PRIVATE-CANARY-42";
const malformed = "not json: " + canary;

const vulnerable = "[geminiClient] Raw response (first 500 chars): " + malformed;
if (!vulnerable.includes(canary)) throw new Error("vulnerable fixture did not expose canary");
console.log("[+] vulnerable logger emits " + canary);

const fixed = "[geminiClient] Failed to parse Gemini JSON response. Response length: " + malformed.length;
if (fixed.includes(canary)) throw new Error("fixed logger still exposes response content");
console.log("[+] fixed logger emits metadata only");
console.log("[+] no Gemini request or live log sink was used");
