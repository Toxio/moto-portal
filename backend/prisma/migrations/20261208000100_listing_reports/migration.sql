CREATE TABLE listing_reports (
  id TEXT PRIMARY KEY,
  "listingId" TEXT NOT NULL REFERENCES listings(id) ON UPDATE CASCADE ON DELETE CASCADE,
  reason TEXT NOT NULL,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  reviewed BOOLEAN NOT NULL DEFAULT false
);
CREATE INDEX "listing_reports_reviewed_createdAt_id_idx" ON listing_reports(reviewed, "createdAt", id);
CREATE INDEX "listing_reports_listingId_idx" ON listing_reports("listingId");
