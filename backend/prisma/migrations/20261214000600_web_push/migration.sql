CREATE TABLE "push_subscriptions" (
  "sessionId" TEXT PRIMARY KEY REFERENCES "sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "endpoint" TEXT NOT NULL UNIQUE,
  "auth" TEXT NOT NULL,
  "p256dh" TEXT NOT NULL
);
