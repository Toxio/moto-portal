CREATE TABLE "community_photos" (
  "messageId" INTEGER PRIMARY KEY REFERENCES "community_messages"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "digest" TEXT NOT NULL,
  "image" BYTEA NOT NULL,
  "thumbnail" BYTEA NOT NULL,
  "width" INTEGER NOT NULL,
  "height" INTEGER NOT NULL
);
