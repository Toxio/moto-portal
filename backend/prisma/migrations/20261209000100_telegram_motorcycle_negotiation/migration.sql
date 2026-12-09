-- The sellers in these Telegram posts explicitly offered to negotiate.
UPDATE listings
SET motorcycle = COALESCE(motorcycle, '{}'::jsonb) || '{"negotiable": true}'::jsonb
WHERE source = 'telegram'
  AND type = 'motorcycle'
  AND NOT (COALESCE(motorcycle, '{}'::jsonb) ? 'negotiable')
  AND "externalId" IN (
    'moto_bazar_ua/40087',
    'moto_bazar_ua/40061',
    'moto_bazar_ua/40040',
    'moto_bazar_ua/40017',
    'moto_bazar_ua/39991',
    'moto_bazar_ua/39972',
    'moto_bazar_ua/39929',
    'moto_bazar_ua/39928',
    'moto_bazar_ua/39875',
    'moto_bazar_ua/39852',
    'moto_bazar_ua/39801',
    'moto_bazar_ua/39788',
    'moto_bazar_ua/39779',
    'moto_bazar_ua/39756',
    'moto_bazar_ua/39740',
    'moto_bazar_ua/39709',
    'moto_bazar_ua/39696',
    'moto_bazar_ua/39690',
    'moto_bazar_ua/39687',
    'moto_bazar_ua/39655'
  );
