BEGIN;
CREATE TYPE "DealMode" AS ENUM ('sale', 'exchange', 'free');
CREATE TYPE "PartKind" AS ENUM ('original', 'aftermarket');
ALTER TABLE listings ADD COLUMN "dealMode" "DealMode" NOT NULL DEFAULT 'sale',
  ADD COLUMN "partKind" "PartKind", ADD COLUMN negotiable BOOLEAN NOT NULL DEFAULT false;
COMMIT;
