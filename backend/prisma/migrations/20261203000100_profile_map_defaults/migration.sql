BEGIN;
ALTER TABLE users
  ADD COLUMN "mapRegion" TEXT NOT NULL DEFAULT '',
  ADD COLUMN "bikeType" TEXT NOT NULL DEFAULT '';

UPDATE users AS u
SET "mapRegion" = p.region, "bikeType" = p."bikeType"
FROM map_presence AS p
WHERE u.id = p."userId";
COMMIT;
