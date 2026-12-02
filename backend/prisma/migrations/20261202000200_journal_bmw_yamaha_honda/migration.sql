INSERT INTO "JournalModel"
  ("id", "brand", "model", "type", "country", "year", "power", "engineVolume", "description", "imageUrl")
SELECT entry.*
FROM (VALUES
  ('bmw-r-1300-gs-2026', 'BMW', 'R 1300 GS', 'enduro', 'Германия', 2026, 145, 1300,
   'Туристический эндуро с оппозитным двухцилиндровым мотором и карданным приводом. Двигатель развивает 145 л. с. и 149 Н·м. Спереди установлена подвеска EVO Telelever, сзади — EVO Paralever.',
   'https://www.bmw-motorrad.co.uk/content/dam/bmwmotorradnsc/common/images/common/mainnavigation/72dpi/2026/nsc-r1300gs-P0NA5-mainnavigation-600x360.jpg.asset.1770761542990.jpg'),
  ('yamaha-r7-2026', 'Yamaha', 'R7', 'sport', 'Япония', 2026, 73, 689,
   'Среднекубатурный спортбайк с рядной «двойкой» CP2. Двигатель объёмом 689 см³ выдаёт 73,4 л. с. при 8750 об/мин. Узкий обтекатель и спортивная посадка рассчитаны на извилистые дороги и трек.',
   'https://cdn2.yamaha-motor.eu/prod/product-assets/2026/YZF700R7/2026-Yamaha-YZF700R7-EU-Icon_Blue-Action-001-03.jpg'),
  ('honda-cbr650r-2024', 'Honda', 'CBR650R', 'sport', 'Япония', 2024, 95, 649,
   'Спортбайк с рядным четырёхцилиндровым двигателем объёмом 649 см³. Мотор развивает 95 л. с. и 63 Н·м. В 2024 году модель получила обновлённый обтекатель и пятидюймовую TFT-панель. Доступна версия с системой Honda E-Clutch.',
   'https://hondanews.eu/image/motorcycles/low/458089/1_1/5?v=2')
) AS entry(id, brand, model, type, country, year, power, volume, description, photo)
WHERE NOT EXISTS (
  SELECT 1 FROM "JournalModel" existing
  WHERE lower(existing."brand") = lower(entry.brand)
    AND lower(existing."model") = lower(entry.model)
    AND existing."year" = entry.year
)
ON CONFLICT ("id") DO NOTHING;
