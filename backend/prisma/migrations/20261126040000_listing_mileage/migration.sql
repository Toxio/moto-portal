ALTER TABLE "listings"
  ADD COLUMN "mileageKm" INTEGER,
  ADD CONSTRAINT "listings_motorcycle_mileage_check" CHECK (
    "mileageKm" IS NULL OR (type = 'motorcycle' AND "mileageKm" BETWEEN 0 AND 9999999)
  );

-- This catalog fixture already states the odometer reading in its description.
UPDATE "listings" SET "mileageKm" = 12000
WHERE id = 'l2' AND "ownerKey" = 'demo-seller' AND type = 'motorcycle'
  AND title = 'Yamaha YZF-R1 2019' AND description = 'Спортбайк в идеале, пробег 12000 км.';
