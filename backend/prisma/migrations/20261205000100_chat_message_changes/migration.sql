BEGIN;
ALTER TABLE listing_chats ADD COLUMN revision INTEGER NOT NULL DEFAULT 0;
ALTER TABLE chat_messages
  ADD COLUMN revision INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "editedAt" TIMESTAMPTZ(3),
  ADD COLUMN "deletedAt" TIMESTAMPTZ(3);
CREATE INDEX "chat_messages_chatId_revision_idx" ON chat_messages ("chatId", revision);
COMMIT;
