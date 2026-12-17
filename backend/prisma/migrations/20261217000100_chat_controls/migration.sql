-- AlterTable
ALTER TABLE "listing_chats" ADD COLUMN     "buyerCleared" INTEGER NOT NULL DEFAULT -1,
ADD COLUMN     "sellerCleared" INTEGER NOT NULL DEFAULT -1;

-- CreateTable
CREATE TABLE "ChatBlock" (
    "ownerId" TEXT NOT NULL,
    "peerId" TEXT NOT NULL,

    CONSTRAINT "ChatBlock_pkey" PRIMARY KEY ("ownerId","peerId")
);

-- CreateTable
CREATE TABLE "ChatReport" (
    "id" TEXT NOT NULL,
    "reporterId" TEXT NOT NULL,
    "peerId" TEXT NOT NULL,
    "chatId" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "reviewed" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ChatReport_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ChatReport_reviewed_createdAt_id_idx" ON "ChatReport"("reviewed", "createdAt", "id");

-- CreateIndex
CREATE UNIQUE INDEX "ChatReport_reporterId_chatId_key" ON "ChatReport"("reporterId", "chatId");

-- AddForeignKey
ALTER TABLE "ChatBlock" ADD CONSTRAINT "ChatBlock_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChatBlock" ADD CONSTRAINT "ChatBlock_peerId_fkey" FOREIGN KEY ("peerId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChatReport" ADD CONSTRAINT "ChatReport_reporterId_fkey" FOREIGN KEY ("reporterId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChatReport" ADD CONSTRAINT "ChatReport_peerId_fkey" FOREIGN KEY ("peerId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChatReport" ADD CONSTRAINT "ChatReport_chatId_fkey" FOREIGN KEY ("chatId") REFERENCES "listing_chats"("id") ON DELETE CASCADE ON UPDATE CASCADE;

