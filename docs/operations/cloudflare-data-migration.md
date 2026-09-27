# PostgreSQL to Cloudflare D1/R2 migration

> 2026-09-27: 本番には移行すべき旧 PostgreSQL のデータがない（新規ローンチ、事業者判断）。このため、以下の移行・照合の手順は今回のリリースでは実施しない。本番の D1/R2 は空の状態から始め、同世代のバックアップと復元の演習（`database-backup-restore-runbook.md`）だけを行う。旧データが見つかった場合は、この手順に戻ること。

The migration is fail-closed. Do not switch traffic until the source database is reachable and an immutable export proves its contents. Customer bundles, SQL exports, and images must live in encrypted operator-controlled storage outside this repository.

## Capture one consistent source generation

1. Download the legacy object store to an encrypted directory outside Git, preserving every key below that directory.
2. Create a mandatory SHA-256 inventory from the downloaded bytes. Symlinks and non-regular files are rejected:

```bash
npm run migration:inventory -- --root <encrypted-path>/source-objects --out <encrypted-path>/source-inventory.json
```

3. Set `LEGACY_DATABASE_URL` and a separate, operator-only `MIGRATION_MANIFEST_SIGNING_KEY` of at least 32 random characters. The signing key must not be stored in the bundle, Git, Wrangler, or application secrets.
4. Run a repeatable-read PostgreSQL export; the exporter copies only inventory-verified bytes into the new immutable bundle:

```bash
npm run migration:export -- --out <encrypted-path>/source-001 --object-inventory <encrypted-path>/source-inventory.json --source-objects <encrypted-path>/source-objects
```

The exporter preserves IDs, timestamps, ownership salts, Stripe identifiers, states, and relationships; lowercases payment/pack emails; moves `Interview.previewImage` bytea into deterministic private PNG objects; records a canonical full-row digest for all 12 tables; verifies every object SHA-256; and signs the complete manifest with HMAC-SHA256. It returns a non-zero status for missing images, duplicate object references, cross-record storage keys, public-only `imagePath`, or missing source bytes.

Resolve every `manifest.json` blocker. Never hand-wave a missing image. Copy it into the bundle, assign a private `imageStorageKey`, regenerate the export, and verify the manifest contains exact object counts and bytes.

## Build and import staging

```bash
npm run migration:build-d1 -- --bundle <encrypted-path>/source-001
npm run db:migrate:staging
npx wrangler d1 execute omoide-ehon-staging-db --env staging --remote --file <encrypted-path>/source-001/d1-import.sql
npm run migration:upload-r2 -- --bundle <encrypted-path>/source-001 --tier staging --fresh-bucket-ack
```

Use only newly-created empty targets and keep the same `MIGRATION_MANIFEST_SIGNING_KEY` in the operator shell for every command. The uploader re-verifies the manifest HMAC, real-path containment, regular-file type, size, and SHA-256 before each put. The generated D1 SQL temporarily inserts historical prepaid payments without `shelfPackId`, then restores the links, so live seat-claim triggers are not replayed and `seatsUsed` remains identical to the source. `wrangler d1 execute --file` is a D1 batch; the local failure fixture proves a later constraint error rolls the earlier statements back.

Collect the target directly from the authenticated Cloudflare account and reconcile it against a live R2 inventory:

```bash
npm run migration:collect-d1 -- --tier staging --account-id <cloudflare-account-id> --database-id <staging-d1-id> --out <encrypted-path>/staging-d1.json
npm run migration:collect-r2 -- --tier staging --account-id <cloudflare-account-id> --r2-remote <staging-r2-remote> --out <encrypted-path>/staging-r2.json
npm run migration:reconcile -- --tier staging --account-id <cloudflare-account-id> --database-id <staging-d1-id> --bundle <encrypted-path>/source-001 --d1 <encrypted-path>/staging-d1.json --r2 <encrypted-path>/staging-r2.json
```

The R2 collector requires a configured rclone remote whose redacted endpoint is exactly `https://<account-id>.r2.cloudflarestorage.com` (rclone v1.59 or later for `--hash-type`). Before signing either target manifest, the scripts verify the authenticated Wrangler account, the live D1 ID/name or R2 bucket, and then collect rows/objects from that verified resource. Offline inventory JSON and caller-supplied resource labels are not accepted as cutover evidence.

`CUTOVER RECONCILIATION OK` requires:

- all 12 table counts and canonical full-row digests to match;
- payment count, total yen, status distribution, Stripe/ownership linkage digest to match;
- shelf/interview/book ownership digests and share-link digest to match;
- no D1 foreign-key or shelf-pack seat invariant violation;
- the expected tier, account, D1 ID/name, and R2 bucket identity to match;
- every D1 image reference to be unique, every key to belong to its record, and the private R2 key set, per-object SHA-256/bytes, total count, and total bytes to match exactly.

After reconciliation, exercise owner cookies, public/private/expired shares, preview/page/cover image access, recovery links, checkout/webhook replay, generation failure, refund, and cron on staging.

## Final production snapshot

Put the source system into read-only mode, wait for in-flight writes to drain, and capture a new repeatable-read bundle. Compare its manifest with the staging source manifest. Import the final full snapshot into newly-created production D1/R2 resources; this safely incorporates the final delta including deletions. Re-run the same reconciliation and do not release on a partial match.

Record source snapshot ID, D1 ID, R2 bucket, Worker version, counts, payment totals/statuses, object count/bytes, operator, reviewer, timestamps, and command transcripts in `external-release-evidence.md`.
