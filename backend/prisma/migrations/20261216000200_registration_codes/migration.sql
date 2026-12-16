CREATE TABLE "registration_codes" (
  "id" TEXT PRIMARY KEY,
  "email" TEXT NOT NULL,
  "codeHash" TEXT NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL
);
CREATE INDEX "registration_codes_expiresAt_idx" ON "registration_codes" ("expiresAt");
