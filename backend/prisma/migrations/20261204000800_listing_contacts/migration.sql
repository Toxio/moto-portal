BEGIN;
ALTER TABLE listings ADD COLUMN "contactName" TEXT, ADD COLUMN "publicEmail" TEXT;

UPDATE listings SET "contactName" = NULLIF(btrim(motorcycle->>'contact'), ''),
                    "publicEmail" = NULLIF(btrim(motorcycle->>'email'), ''),
                    motorcycle = motorcycle - 'contact' - 'email'
WHERE motorcycle ?| ARRAY['contact', 'email'];

UPDATE listing_drafts SET fields = jsonb_strip_nulls(jsonb_build_object(
    'contactName', NULLIF(btrim(fields #>> '{motorcycle,contact}'), ''),
    'publicEmail', NULLIF(btrim(fields #>> '{motorcycle,email}'), '')
)) || ((fields #- '{motorcycle,contact}') #- '{motorcycle,email}')
WHERE (fields->'motorcycle') ?| ARRAY['contact', 'email'];
COMMIT;
