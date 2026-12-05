BEGIN;
CREATE TABLE listing_favorites (
  "userId" TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  "listingId" TEXT NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "dropVersion" INTEGER NOT NULL DEFAULT 0,
  "readVersion" INTEGER NOT NULL DEFAULT 0,
  "oldPrice" NUMERIC(12,2),
  "newPrice" NUMERIC(12,2),
  "dropCurrency" "Currency",
  "droppedAt" TIMESTAMPTZ(3),
  PRIMARY KEY ("userId","listingId")
);
CREATE INDEX listing_favorites_listing_idx ON listing_favorites ("listingId");
CREATE INDEX listing_favorites_page_idx ON listing_favorites ("userId","createdAt" DESC,"listingId" DESC);

-- Capture price changes in the same transaction, including admin edits and imports.
CREATE FUNCTION notify_listing_discount() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE listing_favorites SET "dropVersion" = "dropVersion" + 1,
    "oldPrice" = OLD.price, "newPrice" = NEW.price, "dropCurrency" = NEW.currency,
    "droppedAt" = clock_timestamp()
  WHERE "listingId" = NEW.id AND "userId" IS DISTINCT FROM NEW."ownerId";
  RETURN NEW;
END;
$$;
CREATE TRIGGER listing_price_drop AFTER UPDATE OF price ON listings FOR EACH ROW
WHEN (OLD.status = 'published' AND NEW.status = 'published'
  AND OLD."deletedAt" IS NULL AND NEW."deletedAt" IS NULL
  AND OLD."dealMode" = 'sale' AND NEW."dealMode" = 'sale'
  AND COALESCE(OLD.motorcycle->>'deal','Продажа') <> 'Обмен'
  AND COALESCE(NEW.motorcycle->>'deal','Продажа') <> 'Обмен'
  AND OLD.currency = NEW.currency AND NEW.price < OLD.price)
EXECUTE FUNCTION notify_listing_discount();
COMMIT;
