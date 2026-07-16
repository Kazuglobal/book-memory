#!/usr/bin/env node
import { createHmac, timingSafeEqual } from "node:crypto";

const TTL_MS = 30 * 60 * 1000;
const SECRET = "probe-secret";

function sign(encoded) {
  return createHmac("sha256", SECRET).update("recover:" + encoded).digest("base64url");
}
function createToken(email, now) {
  const payload = { email: email.trim().toLowerCase(), exp: now + TTL_MS };
  const encoded = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return encoded + "." + sign(encoded);
}
function verifyToken(token, now) {
  const i = token.lastIndexOf(".");
  if (i <= 0) return null;
  const encoded = token.slice(0, i), signature = token.slice(i + 1);
  const expected = sign(encoded);
  const a = Buffer.from(expected), b = Buffer.from(signature);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  let payload;
  try { payload = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")); }
  catch { return null; }
  if (typeof payload.email !== "string" || typeof payload.exp !== "number" || payload.exp < now) return null;
  return { email: payload.email };
}

const token = createToken("victim@example.com", 0);
const first = verifyToken(token, 1_000);
const second = verifyToken(token, 2_000);
const expired = verifyToken(token, TTL_MS + 1);
if (!first || !second || expired) throw new Error("probe assumptions failed");
console.log("[+] first redemption accepted:", first.email);
console.log("[+] second redemption accepted with identical token:", second.email);
console.log("[+] token expires after 30 minutes:", expired === null);
console.log("[!] no nonce/jti or spent-token state is consulted; replay remains valid during TTL");
