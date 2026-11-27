BEGIN;

CREATE TABLE staff_audit_log (
  id TEXT PRIMARY KEY,
  "actorId" TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  action TEXT NOT NULL,
  resource TEXT NOT NULL,
  "recordId" TEXT,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX "staff_audit_log_actorId_createdAt_idx"
  ON staff_audit_log ("actorId", "createdAt" DESC);
CREATE INDEX "staff_audit_log_resource_recordId_createdAt_idx"
  ON staff_audit_log (resource, "recordId", "createdAt" DESC);

COMMIT;
