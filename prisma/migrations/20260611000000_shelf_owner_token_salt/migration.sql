-- Audit M-6: shelf owner management.
-- Adds a per-shelf salt used to sign the shelf owner cookie (HMAC), matching
-- the Book/Interview ownership pattern. Existing shelves get a random salt so
-- their (already issued) URLs keep working; nobody holds an owner cookie for
-- them, which matches the pre-migration reality (no owner concept existed).
ALTER TABLE "Shelf" ADD COLUMN "ownerTokenSalt" TEXT;
UPDATE "Shelf" SET "ownerTokenSalt" = gen_random_uuid()::text WHERE "ownerTokenSalt" IS NULL;
ALTER TABLE "Shelf" ALTER COLUMN "ownerTokenSalt" SET NOT NULL;
