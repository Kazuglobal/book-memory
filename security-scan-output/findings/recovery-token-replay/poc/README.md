# Recovery token replay probe

This safe, offline probe mirrors the HMAC payload and verification logic in
`src/lib/bookRecovery.ts`. It does not contact Next.js, email, Stripe, or a
database. The probe redeems one token twice before its 30-minute expiry and
shows that both verifications succeed because verification is stateless.

Run from this directory:

`node recovery-token-replay-probe.mjs`

Expected output:

```text
[+] first redemption accepted: victim@example.com
[+] second redemption accepted with identical token: victim@example.com
[+] token expires after 30 minutes: true
[!] no nonce/jti or spent-token state is consulted; replay remains valid during TTL
```

This is a static behavioral model, not a live exploit. A real integration test
would need a configured Prisma database and mail delivery stack.
