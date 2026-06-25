# Database Backup and Restore Runbook

Use this runbook before launch and after any incident that may affect customer data.

## Backup Requirements

- Production uses a managed Supabase PostgreSQL database.
- Prisma runtime uses `DATABASE_URL`; Prisma migrations use `DIRECT_URL`.
- Automated backups must be enabled before launch.
- Backup retention must cover the expected support and dispute window.
- Backup access must be limited to operators who need production data access.
- Restore tests must never write into production.

## Restore Test Procedure

1. Create or select a non-production restore target.
2. Restore the latest production backup into that target.
3. Set application environment variables to point only to the restore target.
4. Run Prisma read checks against the restored database.
5. Confirm core tables are present: `Shelf`, `Interview`, `Turn`, `Book`, `Page`, `Payment`, and `ShareLink`.
6. Confirm no production email, webhook, AI generation, or payment side effects are enabled in the restore environment.
7. Open a restored book record and confirm page/image references are internally consistent.
8. Record backup timestamp, restore target, operator, duration, and result.

## Recovery Decision Points

- If only generated images are affected, prefer asset-provider restore or book regeneration rather than database rollback.
- If payment records are affected, preserve Stripe object IDs and reconcile against Stripe before changing payment status.
- If interview or book ownership data is affected, restore into a staging database first and compare rows before production repair.
- If secrets may be exposed, rotate affected secrets before restoring application traffic.

## Evidence to Capture

- Backup timestamp and retention window.
- Restore target database name.
- Restore command or provider job ID.
- Schema migration version at restore time.
- Smoke-test result for reading shelves, interviews, books, payments, and share links.
- Operator and reviewer names.
