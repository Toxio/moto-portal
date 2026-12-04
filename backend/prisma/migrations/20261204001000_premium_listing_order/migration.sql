CREATE INDEX "listings_premium_order_idx"
ON "listings" ("status", "isPremium" DESC, "publishedAt" DESC, "id" DESC);

CREATE INDEX "listings_type_premium_order_idx"
ON "listings" ("status", "type", "isPremium" DESC, "publishedAt" DESC, "id" DESC);
