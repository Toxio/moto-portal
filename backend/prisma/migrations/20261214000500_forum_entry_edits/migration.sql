BEGIN;
ALTER TABLE forum_entries ADD COLUMN revision INTEGER NOT NULL DEFAULT 0, ADD COLUMN "editedAt" TIMESTAMPTZ(3);
CREATE TABLE forum_reported_versions (
  "entryId" INTEGER NOT NULL, revision INTEGER NOT NULL, title TEXT, body TEXT NOT NULL, image BYTEA,
  PRIMARY KEY ("entryId", revision)
);
ALTER TABLE forum_reports ADD COLUMN "reportedRevision" INTEGER NOT NULL DEFAULT 0;
INSERT INTO forum_reported_versions ("entryId", revision, title, body, image)
SELECT e.id, e.revision, e.title, e.body, p.image FROM forum_entries e
LEFT JOIN forum_photos p ON p."entryId" = e.id WHERE EXISTS (SELECT 1 FROM forum_reports r WHERE r."entryId" = e.id);
ALTER TABLE forum_reports DROP CONSTRAINT forum_reports_pkey, ADD PRIMARY KEY ("entryId", "reporterId", "reportedRevision");
COMMIT;
