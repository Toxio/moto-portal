CREATE TABLE imported_listing_photos (
    id UUID PRIMARY KEY,
    "listingId" TEXT NOT NULL REFERENCES listings(id) ON DELETE CASCADE ON UPDATE CASCADE,
    image BYTEA NOT NULL,
    thumbnail BYTEA NOT NULL
);
CREATE INDEX "imported_listing_photos_listingId_idx" ON imported_listing_photos("listingId");
