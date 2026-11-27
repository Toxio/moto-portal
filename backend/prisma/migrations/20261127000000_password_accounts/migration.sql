BEGIN;

CREATE TABLE password_credentials (
  email VARCHAR(254) PRIMARY KEY,
  "userId" TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE ON UPDATE CASCADE,
  "passwordHash" TEXT NOT NULL
);
CREATE UNIQUE INDEX "password_credentials_userId_key" ON password_credentials("userId");

CREATE TABLE password_rate_limits (
  key TEXT PRIMARY KEY,
  attempts INTEGER NOT NULL,
  "expiresAt" TIMESTAMPTZ(3) NOT NULL
);
CREATE INDEX "password_rate_limits_expiresAt_idx" ON password_rate_limits("expiresAt");

COMMIT;
