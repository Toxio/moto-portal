ALTER TABLE listings ADD COLUMN "deletedAt" TIMESTAMPTZ(3),
  ADD CONSTRAINT listings_deleted_is_archived CHECK ("deletedAt" IS NULL OR status = 'archived');
