ALTER TABLE listings
  ADD COLUMN "gearSeason" TEXT,
  ADD COLUMN "gearMaterial" TEXT,
  ADD COLUMN "gearSizes" TEXT[] NOT NULL DEFAULT '{}';
