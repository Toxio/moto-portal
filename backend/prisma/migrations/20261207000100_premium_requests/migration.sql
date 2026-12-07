BEGIN;
CREATE TYPE "PremiumState" AS ENUM ('pending', 'approved', 'rejected', 'closed');
CREATE TABLE premium_requests (
  id TEXT PRIMARY KEY,
  "listingId" TEXT NOT NULL REFERENCES listings(id) ON DELETE CASCADE ON UPDATE CASCADE,
  state "PremiumState" NOT NULL DEFAULT 'pending',
  reason TEXT,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX premium_requests_one_pending ON premium_requests ("listingId") WHERE state = 'pending';
CREATE INDEX "premium_requests_state_createdAt_id_idx" ON premium_requests (state, "createdAt", id);
CREATE INDEX "premium_requests_listingId_createdAt_id_idx" ON premium_requests ("listingId", "createdAt", id);

-- Apply the same rule to changes from the seller, AdminJS and direct imports.
CREATE FUNCTION resolve_pending_premium() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.status <> 'published' OR NEW."deletedAt" IS NOT NULL OR NEW."ownerId" IS DISTINCT FROM OLD."ownerId" THEN
    UPDATE premium_requests SET state = 'closed' WHERE "listingId" = NEW.id AND state = 'pending';
  ELSIF NEW."isPremium" THEN
    UPDATE premium_requests SET state = 'approved' WHERE "listingId" = NEW.id AND state = 'pending';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER listing_resolve_pending_premium AFTER UPDATE OF status, "deletedAt", "ownerId", "isPremium"
ON listings FOR EACH ROW EXECUTE FUNCTION resolve_pending_premium();
COMMIT;
