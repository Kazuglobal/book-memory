# Recovery token replay permits repeated owner-cookie minting

## Executive Summary

The book-recovery endpoint accepts a signed email token for 30 minutes, but the token has no nonce, jti, or spent-token record. Every request carrying the same valid bearer token therefore repeats the recovery operation. On each request GET /api/books/recover?token=... looks up all paid books for the token email and emits fresh owner cookies; those cookies are valid for 180 days. A party that obtains a recovery URL can replay it throughout the 30-minute window and mint the long-lived cookies repeatedly.

I reviewed commit a7edd3683c2cf71c3389633f60868015b3f93240 directly, including src/app/api/books/recover/route.ts, src/lib/bookRecovery.ts, and src/lib/bookOwnership.ts. The current branch adds Cache-Control: no-store and Referrer-Policy: no-referrer to redirects, which reduce passive caching and referrer leakage but do not consume the token. I used the offline probe shipped with this report to mirror the signing and verification logic; no live email delivery or Prisma database runtime was available. Project typecheck and the targeted recovery checks passed in the supplied validation run. I classify this as Low (P3): it is a remote, public bearer-token replay primitive, but an attacker still needs the token and cannot forge one without the recovery secret.

## Background

Recovery is intentionally email-driven. A purchaser submits an email to the POST handler; if paid books exist, the server creates an HMAC token and sends a link. The GET handler is the security boundary that turns that link into owner credentials.

The token payload is only an email and expiry:

~~~ts
// src/lib/bookRecovery.ts — createRecoveryToken
const payload: RecoveryPayload = {
  email: normalizeRecoveryEmail(email),
  exp: now + RECOVERY_TOKEN_TTL_MS,
};
const encodedPayload = Buffer.from(JSON.stringify(payload)).toString("base64url");
return encodedPayload + "." + signPayload(encodedPayload);
~~~

The signature authenticates the payload with BOOK_RECOVERY_SECRET (falling back to BOOK_OWNER_SECRET), so an outsider cannot alter the email or expiry. The design does not, however, remember that a particular signed value has been redeemed.

## Vulnerability Details

We first reach the GET entry point with a token in the query string. The handler rate-limits the client and verifies the HMAC:

~~~ts
// src/app/api/books/recover/route.ts — GET
const token = new URL(request.url).searchParams.get("token") ?? "";
const verified = token ? verifyRecoveryToken(token) : null;
if (!verified) {
  return recoveryRedirect(baseUrl + "/recover?error=invalid");
}
const books = await findRecoverableBooks(verified.email);
~~~

verifyRecoveryToken checks the signature and that payload.exp >= now, then returns only the normalized email. There is no database lookup for a token ID, no in-memory set, and no compare-and-delete operation:

~~~ts
// src/lib/bookRecovery.ts — verifyRecoveryToken
if (
  typeof payload.email !== "string" ||
  typeof payload.exp !== "number" ||
  payload.exp < now
) {
  return null;
}
return { email: payload.email };
~~~

If the email has paid, completed or partial books, the same request mints an owner cookie for every matching book:

~~~ts
// src/app/api/books/recover/route.ts — GET
const response = recoveryRedirect(
  baseUrl + "/library?recovered=" + books.length
);
for (const book of books) {
  const cookie = createBookOwnerCookie(book.id, book.ownerTokenSalt);
  response.cookies.set(cookie.name, cookie.value, cookie.options);
}
return response;
~~~

createBookOwnerCookie signs the book ID and its per-book salt, and sets maxAge to 60 * 60 * 24 * 180 seconds (180 days). Thus one stolen 30-minute link can be replayed to regenerate the durable authorization cookies even after the original browser has redeemed it. The no-store response headers apply to intermediaries; they do not alter the server-side acceptance condition, so replaying the URL still follows the same branch.

The resulting state transition is:

~~~text
valid token (email, exp) --GET--> find paid books
       |                                  |
       +-- no spent-token check --------- +--> Set-Cookie ehon_owner_<book>
                                             max-age=180 days
~~~

The issue is token replay, not HMAC forgery or account enumeration. POST keeps the email lookup response uniform, and GET returns a generic invalid/notfound redirect, but a valid bearer remains reusable until expiry.

## Exploitability Analysis

The strongest route is simple replay. We obtain a genuine recovery URL (for example, from a compromised mailbox, a URL logged by an intermediary, or a shared browser history), send it once to establish the expected cookies, then send the identical URL again from another client before exp. Every replay causes a fresh set of owner cookies for all books tied to that email. Because the cookie value is deterministic for a book and its salt, replay does not need to race the first request or coordinate state.

The 30-minute TTL limits the window and the HMAC prevents minting an arbitrary email. Rate limiting can slow a burst from one client key, but it is not a one-time-use guarantee: an attacker can retry later, use another source address, or simply replay once after the victim has clicked. The token is in a query parameter, so operational logging or browser history can become additional bearer copies; the new no-referrer policy helps with one leakage channel but does not invalidate copies already obtained.

A stronger account-takeover claim would require token acquisition, such as mailbox compromise or an authorized test fixture that exposes the URL. I did not test a live mail/DB path, so this report does not claim that the service leaks tokens by itself. The validated primitive is repeated credential minting after token disclosure.

## Proof of Concept

The poc/recovery-token-replay-probe.mjs file is a safe, offline behavioral probe. It mirrors the payload encoding, HMAC domain string, expiry check, and constant-time signature comparison from bookRecovery.ts; it does not contact Next.js, Prisma, Stripe, or an email provider.

Run it from the unpacked report directory:

~~~sh
cd poc
node recovery-token-replay-probe.mjs
~~~

Representative output:

~~~text
[+] first redemption accepted: victim@example.com
[+] second redemption accepted with identical token: victim@example.com
[+] token expires after 30 minutes: true
[!] no nonce/jti or spent-token state is consulted; replay remains valid during TTL
~~~

The probe is intentionally non-destructive and does not create real cookies or touch a database. An integration test should add a configured Prisma fixture, call the GET route twice with the same token, and assert that the second call is rejected once the one-time-use fix is installed.

## Remediation

The invariant should be: a correctly signed recovery token may transition from “unspent” to “spent” exactly once, atomically, before any owner cookies are issued. Add a random jti to the payload and persist a hash of that ID with an expiry. Consume it with a unique constraint/conditional delete so concurrent requests cannot both succeed. A minimal shape is:

~~~ts
// illustrative patch
type RecoveryPayload = { email: string; exp: number; jti: string };

const claim = await prisma.recoveryToken.deleteMany({
  where: { jti: payload.jti, expiresAt: { gte: new Date(now) } },
});
if (claim.count !== 1) return null; // already spent or unknown
// only now call findRecoverableBooks(...) and set owner cookies
~~~

The production implementation should create the row in createRecoveryToken (with a cryptographically random jti), store only a digest if token database confidentiality is a concern, and enforce a unique index on jti. Cleanup of expired rows can be asynchronous because the expiry predicate remains part of consumption. Keep the existing no-store and no-referrer headers as defense in depth, and avoid putting bearer tokens in analytics or application logs.

Regression coverage should exercise the actual route: (1) first redemption returns owner cookies, (2) a second redemption of the identical token returns an invalid/used response and sets no cookies, (3) two concurrent redemptions allow exactly one winner, (4) expired and tampered tokens remain rejected, and (5) separate tokens for the same email each work once.

## Summary

Recovery links are integrity-protected but bearer and currently reusable. During their 30-minute validity period, anyone who obtains one can repeatedly mint 180-day owner cookies for every paid book associated with the email. We demonstrated the replay with a standalone source-faithful probe and verified that the current redirect hardening does not introduce one-time state. Future variant analysis should audit other magic-link or checkout-claim flows for the same “signed and expiring, but never consumed” pattern, and should ensure rate limits are treated as abuse controls rather than replay prevention.
