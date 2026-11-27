ALTER TABLE media ADD COLUMN "storageBytes" INTEGER CHECK ("storageBytes" >= 0);
