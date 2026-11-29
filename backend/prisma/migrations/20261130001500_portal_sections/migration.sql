-- CreateEnum
CREATE TYPE "SubmissionState" AS ENUM ('pending', 'approved', 'rejected');

-- CreateTable
CREATE TABLE "PortalEvent" (
    "id" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "date" TIMESTAMPTZ(3) NOT NULL,
    "endDate" TIMESTAMPTZ(3) NOT NULL,
    "timezone" TEXT NOT NULL,
    "city" TEXT NOT NULL,
    "location" TEXT NOT NULL,
    "imageUrl" TEXT NOT NULL DEFAULT '',
    "sourceUrl" TEXT NOT NULL DEFAULT '',
    "gallery" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "state" "SubmissionState" NOT NULL DEFAULT 'pending',
    "reason" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CHECK ("endDate" > "date"),
    CHECK ("state" <> 'rejected' OR length(trim("reason")) > 0),
    CONSTRAINT "PortalEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "JournalModel" (
    "id" TEXT NOT NULL,
    "brand" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "country" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "power" INTEGER NOT NULL,
    "engineVolume" INTEGER NOT NULL,
    "description" TEXT NOT NULL,
    "imageUrl" TEXT NOT NULL,

    CONSTRAINT "JournalModel_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "JournalVideo" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "youtubeId" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "description" TEXT NOT NULL,

    CONSTRAINT "JournalVideo_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ModelFavorite" (
    "userId" TEXT NOT NULL,
    "modelId" TEXT NOT NULL,

    CONSTRAINT "ModelFavorite_pkey" PRIMARY KEY ("userId","modelId")
);

-- CreateIndex
CREATE INDEX "PortalEvent_state_endDate_idx" ON "PortalEvent"("state", "endDate");

-- CreateIndex
CREATE INDEX "PortalEvent_authorId_createdAt_idx" ON "PortalEvent"("authorId", "createdAt");

-- CreateIndex
CREATE INDEX "JournalModel_brand_model_idx" ON "JournalModel"("brand", "model");

-- CreateIndex
CREATE UNIQUE INDEX "JournalVideo_youtubeId_key" ON "JournalVideo"("youtubeId");

-- AddForeignKey
ALTER TABLE "PortalEvent" ADD CONSTRAINT "PortalEvent_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ModelFavorite" ADD CONSTRAINT "ModelFavorite_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ModelFavorite" ADD CONSTRAINT "ModelFavorite_modelId_fkey" FOREIGN KEY ("modelId") REFERENCES "JournalModel"("id") ON DELETE CASCADE ON UPDATE CASCADE;
