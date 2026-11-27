BEGIN;

LOCK TABLE users, sessions IN ACCESS EXCLUSIVE MODE;

-- Keep historical actor IDs even after a test account is retired.
ALTER TABLE staff_audit_log DROP CONSTRAINT "staff_audit_log_actorId_fkey";

CREATE TEMP TABLE retired_dev_accounts ON COMMIT DROP AS
SELECT id FROM users
WHERE id IN ('dev-support', 'dev-editor')
  AND NOT EXISTS (SELECT FROM external_identities WHERE "userId" = users.id);

INSERT INTO users (id, nickname, role)
SELECT 'dev-admin', 'Администратор', 'admin' WHERE EXISTS (SELECT FROM retired_dev_accounts)
ON CONFLICT (id) DO NOTHING;

-- Only one draft can be active per owner. Preserve all histories and attachments.
WITH active AS (
  SELECT id, row_number() OVER (ORDER BY "updatedAt" DESC, id) AS position
  FROM listing_drafts
  WHERE status = 'active'
    AND ("ownerId" IN (SELECT id FROM retired_dev_accounts) OR "ownerId" = 'dev-admin')
)
UPDATE listing_drafts SET status = 'cancelled'
WHERE id IN (SELECT id FROM active WHERE position > 1);

UPDATE listings SET "ownerId" = 'dev-admin' WHERE "ownerId" IN (SELECT id FROM retired_dev_accounts);
UPDATE listing_drafts SET "ownerId" = 'dev-admin' WHERE "ownerId" IN (SELECT id FROM retired_dev_accounts);
DELETE FROM users WHERE id IN (SELECT id FROM retired_dev_accounts);

-- Retire limited-access sessions before changing their users' roles.
DELETE FROM sessions s USING users u
WHERE s."userId" = u.id
  AND u.role IN ('support', 'editor');

ALTER TYPE "UserRole" RENAME TO "UserRole_legacy";
CREATE TYPE "UserRole" AS ENUM ('user', 'admin');
ALTER TABLE users ALTER COLUMN role DROP DEFAULT;
ALTER TABLE users ALTER COLUMN role TYPE "UserRole" USING
  (CASE WHEN role = 'admin' THEN 'admin' ELSE 'user' END)::"UserRole";
ALTER TABLE users ALTER COLUMN role SET DEFAULT 'user';
DROP TYPE "UserRole_legacy";

COMMIT;
