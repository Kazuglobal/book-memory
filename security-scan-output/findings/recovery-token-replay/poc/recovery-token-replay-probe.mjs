#!/usr/bin/env node
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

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

// Fixed implementation model (v: 2 with jtiHash + one-time consume store)
function hashJti(jti) {
  return createHash("sha256").update("recover-jti:" + jti).digest("hex");
}
function createFixedStore() {
  const records = new Map();
  return {
    issue(email, now) {
      const jti = randomBytes(16).toString("base64url");
      const payload = { v: 2, jti, email: email.trim().toLowerCase(), exp: now + TTL_MS };
      const encoded = Buffer.from(JSON.stringify(payload)).toString("base64url");
      records.set(hashJti(jti), { email: payload.email, expiresAt: payload.exp, consumedAt: null });
      return encoded + "." + sign(encoded);
    },
    consume(token, now) {
      const i = token.lastIndexOf(".");
      if (i <= 0) return null;
      const encoded = token.slice(0, i), signature = token.slice(i + 1);
      const expected = sign(encoded);
      const a = Buffer.from(expected), b = Buffer.from(signature);
      if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
      let payload;
      try { payload = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")); }
      catch { return null; }
      if (payload.v !== 2 || typeof payload.jti !== "string" || payload.jti.length < 16 || typeof payload.email !== "string" || typeof payload.exp !== "number" || payload.exp < now) return null;
      const row = records.get(hashJti(payload.jti));
      if (!row || row.consumedAt !== null || row.expiresAt <= now) return null;
      row.consumedAt = now;
      return { email: payload.email };
    },
  };
}

const token = createToken("victim@example.com", 0);
const first = verifyToken(token, 1_000);
const second = verifyToken(token, 2_000);
const expired = verifyToken(token, TTL_MS + 1);
if (!first || !second || expired) throw new Error("probe assumptions failed");
console.log("[+] vulnerable: first redemption accepted:", first.email);
console.log("[+] vulnerable: second redemption accepted with identical token:", second.email);
console.log("[+] vulnerable: token expires after 30 minutes:", expired === null);

const fixedStore = createFixedStore();
const fixedToken = fixedStore.issue("victim@example.com", 0);
const fixedFirst = fixedStore.consume(fixedToken, 1_000);
const fixedReplay = fixedStore.consume(fixedToken, 2_000);
if (!fixedFirst || fixedReplay !== null) throw new Error("fixed one-time redemption check failed");
console.log("[+] fixed: first redemption accepted:", fixedFirst.email);
console.log("[+] fixed: second redemption rejected (consumedAt enforced):", fixedReplay === null);

