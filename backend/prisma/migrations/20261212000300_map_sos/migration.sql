ALTER TABLE "map_presence"
  ADD COLUMN "sosReason" TEXT,
  ADD COLUMN "sosUntil" TIMESTAMPTZ(3),
  ADD COLUMN "sosOnly" BOOLEAN NOT NULL DEFAULT false,
  ADD CONSTRAINT map_sos_state CHECK (
    ("sosReason" IS NULL AND "sosUntil" IS NULL AND NOT "sosOnly")
    OR ("sosReason" IS NOT NULL AND "sosReason" IN ('flat_tire','crash','engine','unwell') AND "sosUntil" IS NOT NULL)
  );
