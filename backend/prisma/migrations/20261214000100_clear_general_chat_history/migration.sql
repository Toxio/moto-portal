-- One-time cleanup. Preserve messages posted after the cleanup request.
DELETE FROM "community_messages"
WHERE "room" = 'general'
  AND "createdAt" <= TIMESTAMPTZ '2026-12-14 12:22:46+00';
