-- Specifications and studio image: Ducati Panigale V2, model year 2025.
INSERT INTO "JournalModel"
  ("id", "brand", "model", "type", "country", "year", "power", "engineVolume", "description", "imageUrl")
SELECT
  'ducati-panigale-v2-2025', 'Ducati', 'Panigale V2', 'sport', 'Италия', 2025, 120, 890,
  'Двухцилиндровый спортбайк для дороги и трека. Двигатель V2 с углом развала 90° развивает 120 л. с. при 10 750 об/мин. В базовой версии установлены регулируемая вилка Marzocchi и задний амортизатор Kayaba. В стандартное оснащение входят квикшифтер Ducati Quick Shift 2.0 и ABS с учётом наклона мотоцикла.',
  'https://images.ctfassets.net/x7j9qwvpvr5s/5S5M8mRNt2rRVeIizXwuUA/8b67faadc1a767de937374d27d7a592e/2025-07-31_Panigale-V2-MY25-360_0017_it-16.png?fm=webp&q=85&w=1200'
WHERE NOT EXISTS (
  SELECT 1 FROM "JournalModel"
  WHERE lower("brand") = 'ducati' AND lower("model") = 'panigale v2' AND "year" = 2025
)
ON CONFLICT ("id") DO NOTHING;
