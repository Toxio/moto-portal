BEGIN;

-- Early development seeds used shorter Russian descriptions than the published catalog.
UPDATE bike_parts AS part
SET "descriptionUk" = seed.uk
FROM (VALUES
  ('seat', 'Сиденье и обивка', 'Сидіння та оббивка'),
  ('brakes', 'Диски, колодки, суппорты, ABS', 'Гальмівні диски, колодки, супорти та компоненти ABS'),
  ('front-wheel', 'Передний диск, шина, тормозной диск', 'Передній колісний диск, шина та гальмівний диск'),
  ('rear-wheel', 'Задний диск, шина, тормозной диск', 'Задній колісний диск, шина та гальмівний диск'),
  ('exhaust', 'Глушитель и коллектор', 'Глушник і випускний колектор'),
  ('handlebar', 'Руль, грипсы, переключатели', 'Кермо, гріпси та перемикачі')
) AS seed(id, ru, uk)
WHERE part.id = seed.id AND part.description = seed.ru
  AND NULLIF(BTRIM(part."descriptionUk"), '') IS NULL;

UPDATE bike_parts SET description = 'Колесо в сборе или его части, включая обод, ступицу и спицы.'
WHERE name = 'Колесо' AND description = 'Колесо';
UPDATE bike_parts SET "descriptionUk" = 'Колесо в зборі або його частини, зокрема обід, маточина та спиці.'
WHERE name = 'Колесо' AND description = 'Колесо в сборе или его части, включая обод, ступицу и спицы.'
  AND COALESCE(NULLIF(BTRIM("descriptionUk"), ''), 'Колесо') = 'Колесо';

-- Match the existing copy in each language independently to preserve editorial changes.
UPDATE "JournalVideo"
SET "titleUk" = 'Екстрене гальмування на мотоциклі: теорія і реальність'
WHERE "youtubeId" = '7YPkxD_i4ME'
  AND "titleUk" = 'Екстрене гальмування на мото: теорія vs реальність';
UPDATE "JournalVideo"
SET "descriptionUk" = 'Перша частина серії про екстрене гальмування на мотоциклі. Автор порівнює теорію з досвідом на дорозі й наводить такі цифри: 92 % мотоциклістів ніколи не відпрацьовували екстрене гальмування, хоча потреба в ньому виникає в середньому раз на 1 500 км.'
WHERE "youtubeId" = '7YPkxD_i4ME'
  AND "descriptionUk" = '92% мотоциклістів ніколи не тренували екстрене гальмування. А ситуація, де воно потрібне — в середньому раз на 1,500 км. Теорія екстреного гальмування vs реальний досвід на дорозі. Перша частина серії про гальмування.';
UPDATE "JournalVideo"
SET "descriptionUk" = 'Автор розбирає 27 типів мотоаварій на реальних прикладах: від зіткнень під час повороту ліворуч до падінь на слизькому покритті. У центрі уваги — обставини, що повторюються в різних аваріях.'
WHERE "youtubeId" = 'LdDv3xsV3Rs'
  AND "descriptionUk" = 'Кожна аварія мала причину — і більшість повторюються. 27 типів мотоаварій з реальними прикладами: від лівого повороту до слизької поверхні. Один з найповніших розборів на YouTube UA';

COMMIT;
