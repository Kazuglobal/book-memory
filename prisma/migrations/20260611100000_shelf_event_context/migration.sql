-- Shelf gains reunion-event context shown on the public shelf page
ALTER TABLE "Shelf" ADD COLUMN "eventDate" TIMESTAMP(3);
ALTER TABLE "Shelf" ADD COLUMN "description" TEXT;
