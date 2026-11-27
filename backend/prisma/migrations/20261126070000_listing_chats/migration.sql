BEGIN;

CREATE TABLE listing_chats (
  id TEXT PRIMARY KEY,
  "listingId" TEXT NOT NULL REFERENCES listings(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  "buyerId" TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  "sellerId" TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "messageCount" INTEGER NOT NULL DEFAULT 0,
  CHECK ("buyerId" <> "sellerId")
);

CREATE UNIQUE INDEX "listing_chats_listingId_buyerId_key" ON listing_chats ("listingId", "buyerId");
CREATE INDEX "listing_chats_buyerId_updatedAt_id_idx" ON listing_chats ("buyerId", "updatedAt" DESC, id DESC);
CREATE INDEX "listing_chats_sellerId_updatedAt_id_idx" ON listing_chats ("sellerId", "updatedAt" DESC, id DESC);

CREATE TABLE chat_messages (
  id TEXT PRIMARY KEY,
  "chatId" TEXT NOT NULL REFERENCES listing_chats(id) ON DELETE CASCADE ON UPDATE CASCADE,
  "senderId" TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  "clientMessageId" UUID NOT NULL,
  sequence INTEGER NOT NULL CHECK (sequence > 0),
  text VARCHAR(2000) NOT NULL CHECK (length(trim(text)) > 0),
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX "chat_messages_chatId_sequence_key" ON chat_messages ("chatId", sequence);
CREATE UNIQUE INDEX "chat_messages_chatId_senderId_clientMessageId_key" ON chat_messages ("chatId", "senderId", "clientMessageId");
CREATE INDEX "chat_messages_senderId_createdAt_idx" ON chat_messages ("senderId", "createdAt");

COMMIT;
