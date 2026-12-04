ALTER TABLE sessions ADD COLUMN "onlineUntil" TIMESTAMPTZ(3);
CREATE INDEX "sessions_userId_onlineUntil_idx" ON sessions ("userId", "onlineUntil" DESC);
