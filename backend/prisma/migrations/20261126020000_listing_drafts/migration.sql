-- CreateEnum
CREATE TYPE "DraftStatus" AS ENUM ('active', 'published', 'cancelled');

-- CreateEnum
CREATE TYPE "MediaStatus" AS ENUM ('pending', 'ready');

-- AlterTable
ALTER TABLE "listings" ADD COLUMN     "imageUrls" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- CreateTable
CREATE TABLE "listing_drafts" (
    "id" TEXT NOT NULL,
    "ownerKey" TEXT NOT NULL,
    "status" "DraftStatus" NOT NULL DEFAULT 'active',
    "version" INTEGER NOT NULL DEFAULT 0,
    "fields" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "listingId" TEXT,

    CONSTRAINT "listing_drafts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "conversations" (
    "id" TEXT NOT NULL,
    "draftId" TEXT NOT NULL,

    CONSTRAINT "conversations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "messages" (
    "id" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "clientMessageId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "fields" JSONB NOT NULL,

    CONSTRAINT "messages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "media" (
    "id" TEXT NOT NULL,
    "draftId" TEXT NOT NULL,
    "status" "MediaStatus" NOT NULL DEFAULT 'pending',
    "position" INTEGER NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "media_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "listing_drafts_listingId_key" ON "listing_drafts"("listingId");

-- CreateIndex
CREATE UNIQUE INDEX "conversations_draftId_key" ON "conversations"("draftId");

-- CreateIndex
CREATE UNIQUE INDEX "messages_conversationId_clientMessageId_key" ON "messages"("conversationId", "clientMessageId");

-- CreateIndex
CREATE UNIQUE INDEX "messages_conversationId_version_key" ON "messages"("conversationId", "version");

-- CreateIndex
CREATE INDEX "media_draftId_position_idx" ON "media"("draftId", "position");

-- AddForeignKey
ALTER TABLE "listing_drafts" ADD CONSTRAINT "listing_drafts_listingId_fkey" FOREIGN KEY ("listingId") REFERENCES "listings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_draftId_fkey" FOREIGN KEY ("draftId") REFERENCES "listing_drafts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "messages" ADD CONSTRAINT "messages_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "conversations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "media" ADD CONSTRAINT "media_draftId_fkey" FOREIGN KEY ("draftId") REFERENCES "listing_drafts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Keep exactly one resumable conversation per test owner.
CREATE UNIQUE INDEX "listing_drafts_one_active_per_owner"
ON "listing_drafts" ("ownerKey") WHERE "status" = 'active';
