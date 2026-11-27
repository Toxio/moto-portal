-- CreateEnum
CREATE TYPE "ListingType" AS ENUM ('motorcycle', 'part', 'gear');

-- CreateEnum
CREATE TYPE "ListingCondition" AS ENUM ('new', 'used', 'for-parts');

-- CreateEnum
CREATE TYPE "BikeCategory" AS ENUM ('sport', 'chopper', 'touring', 'cruiser', 'enduro', 'retro', 'gear', 'parts');

-- CreateEnum
CREATE TYPE "Currency" AS ENUM ('EUR', 'UAH', 'USD');

-- CreateEnum
CREATE TYPE "ListingSource" AS ENUM ('manual', 'olx', 'autoria');

-- CreateEnum
CREATE TYPE "ListingStatus" AS ENUM ('published', 'sold', 'archived');

-- CreateTable
CREATE TABLE "listings" (
    "id" TEXT NOT NULL,
    "ownerKey" TEXT NOT NULL,
    "type" "ListingType" NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "price" DECIMAL(12,2) NOT NULL,
    "currency" "Currency" NOT NULL,
    "brand" TEXT,
    "model" TEXT,
    "year" INTEGER,
    "condition" "ListingCondition" NOT NULL,
    "category" "BikeCategory",
    "partId" TEXT,
    "city" TEXT NOT NULL,
    "imageUrl" TEXT NOT NULL,
    "isPremium" BOOLEAN NOT NULL DEFAULT false,
    "source" "ListingSource" NOT NULL DEFAULT 'manual',
    "status" "ListingStatus" NOT NULL DEFAULT 'published',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "publishedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "listings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "listings_status_publishedAt_id_idx" ON "listings"("status", "publishedAt" DESC, "id" DESC);

-- CreateIndex
CREATE INDEX "listings_status_type_publishedAt_id_idx" ON "listings"("status", "type", "publishedAt" DESC, "id" DESC);

-- CreateIndex
CREATE INDEX "listings_partId_idx" ON "listings"("partId");

-- AddForeignKey
ALTER TABLE "listings" ADD CONSTRAINT "listings_partId_fkey" FOREIGN KEY ("partId") REFERENCES "bike_parts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

