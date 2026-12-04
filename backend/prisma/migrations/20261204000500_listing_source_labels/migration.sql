BEGIN;
CREATE TABLE "ListingSourceLabel" (
  "id" TEXT PRIMARY KEY,
  "name" TEXT NOT NULL UNIQUE,
  "nameUk" TEXT
);
INSERT INTO "ListingSourceLabel" ("id", "name", "nameUk")
VALUES ('olx', 'OLX', 'OLX'), ('autoria', 'AUTO.RIA', 'AUTO.RIA'), ('viber', 'Viber', 'Viber');

ALTER TABLE listings ALTER COLUMN source DROP DEFAULT,
  ALTER COLUMN source DROP NOT NULL, ALTER COLUMN "ownerId" DROP NOT NULL;
ALTER TABLE listings ALTER COLUMN source TYPE TEXT USING NULLIF(source::text, 'manual');
ALTER TABLE listings ADD COLUMN "externalId" TEXT,
  ADD CONSTRAINT listings_source_fkey FOREIGN KEY (source) REFERENCES "ListingSourceLabel"(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT listings_seller_or_source CHECK ("ownerId" IS NOT NULL OR source IS NOT NULL),
  ADD CONSTRAINT listings_external_source CHECK ("externalId" IS NULL OR source IS NOT NULL);
CREATE UNIQUE INDEX "listings_source_externalId_key" ON listings(source, "externalId");
DROP TYPE "ListingSource";
COMMIT;
