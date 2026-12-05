BEGIN;
ALTER TABLE chat_messages
  ADD COLUMN exchange JSONB,
  ADD COLUMN "exchangeState" TEXT,
  ADD COLUMN "offeredListingId" TEXT REFERENCES listings(id) ON DELETE SET NULL,
  ADD CONSTRAINT chat_exchange_state CHECK (
    (exchange IS NULL AND "exchangeState" IS NULL AND "offeredListingId" IS NULL)
    OR (exchange IS NOT NULL AND "exchangeState" IS NOT NULL AND "exchangeState" IN ('active','withdrawn','declined'))
  );
CREATE UNIQUE INDEX chat_exchange_active_pair ON chat_messages ("chatId","offeredListingId")
  WHERE "exchangeState"='active' AND "deletedAt" IS NULL;
COMMIT;
