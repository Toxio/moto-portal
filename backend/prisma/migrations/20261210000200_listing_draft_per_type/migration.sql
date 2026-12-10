BEGIN;
CREATE UNIQUE INDEX listing_drafts_active_owner_type
ON listing_drafts ("ownerId", (COALESCE(fields->>'type', '')))
WHERE status = 'active';
DROP INDEX listing_drafts_one_active_per_owner;
COMMIT;
