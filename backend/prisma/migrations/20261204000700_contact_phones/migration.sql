BEGIN;
ALTER TABLE users ADD COLUMN phone TEXT;
ALTER TABLE listings ADD COLUMN phone TEXT;

-- Preserve existing motorcycle contacts and promote only explicitly labelled Viber seller numbers.
CREATE FUNCTION pg_temp.dial_number(value text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN digits ~ '^\+?[0-9]{7,15}$' THEN digits END
  FROM (SELECT translate(btrim(value), ' ()-', '') AS digits) cleaned
$$;
UPDATE listings SET phone = pg_temp.dial_number(motorcycle->>'phone'), motorcycle = motorcycle - 'phone'
WHERE pg_temp.dial_number(motorcycle->>'phone') IS NOT NULL;
UPDATE listing_drafts
SET fields = (fields #- '{motorcycle,phone}') || jsonb_build_object('phone', pg_temp.dial_number(fields #>> '{motorcycle,phone}'))
WHERE NOT (fields ? 'phone') AND pg_temp.dial_number(fields #>> '{motorcycle,phone}') IS NOT NULL;
WITH contacts AS (
  SELECT id, pg_temp.dial_number(substring(description FROM E'\\nТелефон продавця: ([+0-9 ()-]+)$')) AS number
  FROM listings WHERE source = 'viber' AND phone IS NULL
)
UPDATE listings l SET phone = CASE WHEN c.number ~ '^0[0-9]{9}$' THEN '+38' || c.number ELSE c.number END,
  description = regexp_replace(l.description, E'\\n+Телефон продавця: [+0-9 ()-]+$', '')
FROM contacts c WHERE l.id = c.id AND c.number IS NOT NULL;
COMMIT;
