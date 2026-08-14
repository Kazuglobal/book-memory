# Cloudflare D1/R2 backup and restore drill

A D1 export without the corresponding R2 generation is not an application backup. Store all generations in encrypted operator-controlled storage outside the repository.

## Same-generation backup

Configure an authenticated rclone R2 remote, then run:

Set the same operator-only `MIGRATION_MANIFEST_SIGNING_KEY` used for cutover evidence before running the command. Do not store this key in the backup generation.

```bash
npm run backup:cloudflare -- --tier staging --out <encrypted-path>/staging-20260811T120000Z --r2-remote <rclone-remote>:omoide-ehon-staging-assets
```

For production, also pass `--allow-production-read`. The command:

- exports the selected D1 database;
- copies the matching private R2 bucket with immutable semantics;
- computes SHA-256 directly over every copied regular R2 object and rejects symlinks;
- records D1 and inventory SHA-256, object count, bytes, tier, database, and generation ID in an HMAC-signed `generation-manifest.json`.

Do not reuse an output directory. Record retention, access control, operator, and evidence location separately; never commit the generation.

## Restore drill

1. Create a new non-production D1 database and private R2 bucket. Never restore over staging or production.
2. Verify the manifest HMAC and every recorded SHA-256 before using the files.
3. Import `d1.sql` into the new D1 database and require `PRAGMA foreign_key_check` to return no rows.
4. Copy the generation's `r2/` directory into the new private bucket with immutable/no-overwrite behavior.
5. Bind a temporary Worker environment to those resources. Use test Stripe, disable external email/AI side effects, and use separate cron/owner secrets.
6. Collect signed D1/R2 cutover manifests and compare the expected tier/resource IDs, all-table row digests, payment totals/statuses, ownership/share digests, unique key sets, per-object SHA-256/bytes, and total bytes.
7. Read representative shelves, interviews, books, pages, payments, previews, covers, owner-only views, and public/private/expired shares.
8. Record target IDs, Worker version, start/end time, result, discrepancies, operator, and reviewer in `external-release-evidence.md`.

Application rollback uses a prior Worker version. Data recovery restores a validated same-generation D1/R2 pair into new resources, then changes bindings after review.
