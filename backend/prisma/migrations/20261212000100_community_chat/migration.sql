CREATE TABLE "community_messages" (
  "id" SERIAL PRIMARY KEY,
  "room" TEXT NOT NULL,
  "senderId" TEXT NOT NULL REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "clientMessageId" UUID NOT NULL,
  "text" TEXT NOT NULL,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "community_messages_room_senderId_clientMessageId_key"
  ON "community_messages" ("room", "senderId", "clientMessageId");
CREATE INDEX "community_messages_room_id_idx" ON "community_messages" ("room", "id");
CREATE INDEX "community_messages_senderId_createdAt_idx" ON "community_messages" ("senderId", "createdAt");
