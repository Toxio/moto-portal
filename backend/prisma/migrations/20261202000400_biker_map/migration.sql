BEGIN;
CREATE TABLE map_presence (
  "userId" TEXT PRIMARY KEY REFERENCES users(id) ON UPDATE CASCADE ON DELETE CASCADE,
  version UUID NOT NULL, region TEXT NOT NULL,
  lat DOUBLE PRECISION NOT NULL CHECK (lat BETWEEN -90 AND 90),
  lng DOUBLE PRECISION NOT NULL CHECK (lng BETWEEN -180 AND 180),
  "bikeType" TEXT NOT NULL, km INTEGER NOT NULL CHECK (km BETWEEN 0 AND 3000),
  "kmDay" TEXT NOT NULL, "seenAt" TIMESTAMPTZ(3) NOT NULL
);
CREATE INDEX "map_presence_seenAt_idx" ON map_presence ("seenAt");
CREATE INDEX "map_presence_region_seenAt_idx" ON map_presence (region, "seenAt");
ALTER TABLE listing_chats ALTER COLUMN "listingId" DROP NOT NULL;
CREATE UNIQUE INDEX direct_chat_participants ON listing_chats
  (least("buyerId", "sellerId"), greatest("buyerId", "sellerId")) WHERE "listingId" IS NULL;
COMMIT;
