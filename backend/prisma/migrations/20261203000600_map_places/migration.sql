CREATE TYPE "MapPlaceKind" AS ENUM ('workshop', 'shop', 'meetup');

CREATE TABLE "MapPlace" (
  "id" TEXT PRIMARY KEY,
  "authorId" TEXT REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  "requestKey" UUID,
  "kind" "MapPlaceKind" NOT NULL,
  "title" TEXT NOT NULL,
  "address" TEXT NOT NULL,
  "description" TEXT NOT NULL DEFAULT '',
  "region" TEXT NOT NULL,
  "lat" DOUBLE PRECISION NOT NULL CHECK ("lat" BETWEEN -85 AND 85),
  "lng" DOUBLE PRECISION NOT NULL CHECK ("lng" BETWEEN -180 AND 180),
  "contactEmail" TEXT NOT NULL DEFAULT '',
  "state" "SubmissionState" NOT NULL DEFAULT 'pending',
  "paymentConfirmed" BOOLEAN NOT NULL DEFAULT false,
  "reason" TEXT NOT NULL DEFAULT '',
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK ("state" <> 'approved' OR "kind" <> 'shop' OR "paymentConfirmed")
);
CREATE UNIQUE INDEX "MapPlace_authorId_requestKey_key" ON "MapPlace" ("authorId", "requestKey");
CREATE INDEX "MapPlace_state_region_lat_lng_idx" ON "MapPlace" ("state", "region", "lat", "lng");
CREATE INDEX "MapPlace_authorId_createdAt_idx" ON "MapPlace" ("authorId", "createdAt");
