CREATE TABLE "search_dialogs" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "version" INTEGER NOT NULL DEFAULT 0,
    "filters" JSONB NOT NULL DEFAULT '{}',
    "turns" JSONB NOT NULL DEFAULT '[]',
    "expiresAt" TIMESTAMPTZ(3) NOT NULL
);
CREATE INDEX "search_dialogs_expiresAt_idx" ON "search_dialogs" ("expiresAt");
