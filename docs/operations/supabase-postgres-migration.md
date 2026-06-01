# Supabase PostgreSQL Migration

Date: 2026-05-14

## Current State

- Prisma datasource is PostgreSQL in `prisma/schema.prisma`.
- Runtime database access uses `DATABASE_URL`.
- Prisma migration access uses `DIRECT_URL`.
- The migration history has been reset to a fresh PostgreSQL baseline at `prisma/migrations/20260514000000_postgresql_baseline/migration.sql`.
- The baseline enables RLS on application tables and revokes table access from Supabase `anon` and `authenticated` roles. The app is expected to access these tables only from the server-side Prisma role.

## Supabase Setup

Create a dedicated Prisma database user in the Supabase SQL editor:

```sql
create user "prisma" with password 'replace_with_generated_password' bypassrls createdb;
grant "prisma" to "postgres";

grant usage on schema public to prisma;
grant create on schema public to prisma;
grant all on all tables in schema public to prisma;
grant all on all routines in schema public to prisma;
grant all on all sequences in schema public to prisma;
alter default privileges for role postgres in schema public grant all on tables to prisma;
alter default privileges for role postgres in schema public grant all on routines to prisma;
alter default privileges for role postgres in schema public grant all on sequences to prisma;
```

Use generated credentials, not a reused password.

## Environment Variables

For serverless hosting:

```env
DATABASE_URL="postgresql://prisma.[PROJECT-REF]:[PRISMA-PASSWORD]@[DB-REGION].pooler.supabase.com:6543/postgres?pgbouncer=true"
DIRECT_URL="postgresql://prisma.[PROJECT-REF]:[PRISMA-PASSWORD]@[DB-REGION].pooler.supabase.com:5432/postgres"
```

`DATABASE_URL` is the runtime connection and can use Supavisor transaction pooling. `DIRECT_URL` is for Prisma migrations and must use a direct or session-mode connection, not transaction pooling.

## Deploy

Apply the baseline migration to an empty Supabase project:

```powershell
npm run db:migrate:deploy
```

Then verify migration state:

```powershell
npm run db:migrate:status
```

## Notes

- Do not run this baseline over an existing production database that already has user data.
- If existing SQLite data must be preserved, export and transform it into PostgreSQL in a staging project first, then verify counts and ownership fields before cutover.
- Keep Supabase Data API disabled for this schema if it is not needed. If it is enabled later, add explicit RLS policies and tests before granting `anon` or `authenticated` access.
