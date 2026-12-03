BEGIN;
ALTER TABLE "MapPlace"
  ADD COLUMN "titleUk" TEXT,
  ADD COLUMN "addressUk" TEXT,
  ADD COLUMN "descriptionUk" TEXT,
  ADD COLUMN "website" TEXT NOT NULL DEFAULT '',
  ADD COLUMN "imageUrl" TEXT NOT NULL DEFAULT '';
ALTER TABLE "EventPhoto" ADD COLUMN "placeId" TEXT UNIQUE REFERENCES "MapPlace"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "EventPhoto" ADD CHECK ("placeId" IS NULL OR "eventId" IS NULL);

-- Translate the seeded wording only where the corresponding field has not been edited.
WITH copy(id, uk_title, ru_title, uk_address, ru_address, uk_description, ru_description) AS (VALUES
 ('kyiv-meetup-obolon','Оболонська набережна · Мажорка','Оболонская набережная · Мажорка','Київ, вул. Прирічна, біля будинку 5','Киев, ул. Приречная, у дома 5','Місце зустрічі біля причалу «Оболонь». Орієнтир — поворот Прирічної вулиці біля набережної.','Место встречи у причала «Оболонь». Ориентир — поворот Приречной улицы у набережной.'),
 ('kyiv-meetup-poshtova','Поштова площа','Почтовая площадь','Київ, Поштова площа','Киев, Почтовая площадь','Місце зустрічі на Подолі біля Річкового вокзалу. Мітка вказує на площу.','Место встречи на Подоле у Речного вокзала. Метка указывает на площадь.'),
 ('kyiv-meetup-lavina','Паркінг Lavina Mall','Парковка Lavina Mall','Київ, вул. Берковецька, 6Д','Киев, ул. Берковецкая, 6Д','Місце зустрічі райдерів на відкритій стоянці біля торгового центру.','Место встречи райдеров на открытой стоянке у торгового центра.')
)
UPDATE "MapPlace" p SET
  "titleUk"=CASE WHEN p.title=c.uk_title THEN p.title END,
  title=CASE WHEN p.title=c.uk_title THEN c.ru_title ELSE p.title END,
  "addressUk"=CASE WHEN p.address=c.uk_address THEN p.address END,
  address=CASE WHEN p.address=c.uk_address THEN c.ru_address ELSE p.address END,
  "descriptionUk"=CASE WHEN p.description=c.uk_description THEN p.description END,
  description=CASE WHEN p.description=c.uk_description THEN c.ru_description ELSE p.description END
FROM copy c WHERE c.id=p.id;
UPDATE "MapPlaceType" SET icon='🚩' WHERE id='meetup' AND icon='👥'
  AND NOT EXISTS (SELECT 1 FROM "MapPlaceType" WHERE icon='🚩');
COMMIT;
