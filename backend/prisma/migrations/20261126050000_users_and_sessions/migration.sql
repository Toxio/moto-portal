BEGIN;

CREATE TYPE "UserRole" AS ENUM ('user', 'support', 'editor', 'admin');
CREATE TABLE users (
  id TEXT PRIMARY KEY,
  nickname TEXT NOT NULL,
  email TEXT,
  city TEXT NOT NULL DEFAULT '',
  "bikeIcon" TEXT NOT NULL DEFAULT '🏍️',
  role "UserRole" NOT NULL DEFAULT 'user',
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE external_identities (
  id TEXT PRIMARY KEY,
  provider TEXT NOT NULL,
  subject TEXT NOT NULL,
  "userId" TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX external_identities_provider_subject_key ON external_identities(provider, subject);

CREATE TABLE sessions (
  id TEXT PRIMARY KEY,
  "userId" TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE ON UPDATE CASCADE,
  provider TEXT NOT NULL,
  "expiresAt" TIMESTAMPTZ(3) NOT NULL
);
CREATE INDEX "sessions_expiresAt_idx" ON sessions("expiresAt");
CREATE INDEX "sessions_userId_idx" ON sessions("userId");

CREATE TABLE oauth_attempts (
  "stateHash" TEXT PRIMARY KEY,
  "browserHash" TEXT NOT NULL,
  provider TEXT NOT NULL,
  verifier TEXT NOT NULL,
  "returnTo" TEXT NOT NULL,
  "expiresAt" TIMESTAMPTZ(3) NOT NULL
);
CREATE INDEX "oauth_attempts_expiresAt_idx" ON oauth_attempts("expiresAt");

-- Existing owner keys identify real, distinct local sellers. Preserve their IDs and their inventory.
-- Media ownership continues to follow its required draft foreign key.
ALTER TABLE listings RENAME COLUMN "ownerKey" TO "ownerId";
ALTER TABLE listing_drafts RENAME COLUMN "ownerKey" TO "ownerId";
INSERT INTO users(id, nickname)
SELECT "ownerId", CASE "ownerId"
  WHEN 'dev-a' THEN 'Райдер A'
  WHEN 'dev-b' THEN 'Райдер B'
  WHEN 'demo-seller' THEN 'La Moto'
  ELSE 'Мотоциклист'
END FROM (SELECT "ownerId" FROM listings UNION SELECT "ownerId" FROM listing_drafts) owners;

ALTER TABLE listings ADD CONSTRAINT "listings_ownerId_fkey"
  FOREIGN KEY ("ownerId") REFERENCES users(id) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE listing_drafts ADD CONSTRAINT "listing_drafts_ownerId_fkey"
  FOREIGN KEY ("ownerId") REFERENCES users(id) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE listings ADD COLUMN revision INTEGER NOT NULL DEFAULT 0;
CREATE INDEX "listings_ownerId_publishedAt_id_idx" ON listings("ownerId", "publishedAt" DESC, id DESC);

COMMIT;
