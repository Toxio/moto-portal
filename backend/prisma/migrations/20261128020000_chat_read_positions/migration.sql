BEGIN;
ALTER TABLE listing_chats
  ADD COLUMN "buyerReadThrough" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "sellerReadThrough" INTEGER NOT NULL DEFAULT 0;
-- Earlier conversations had no read receipts. Start notifications with new messages.
UPDATE listing_chats SET "buyerReadThrough" = "messageCount", "sellerReadThrough" = "messageCount";
COMMIT;
