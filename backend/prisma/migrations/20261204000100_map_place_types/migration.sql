BEGIN;

CREATE TABLE "MapPlaceType" (
  "id" TEXT PRIMARY KEY,
  "name" TEXT NOT NULL UNIQUE,
  "nameUk" TEXT NOT NULL UNIQUE,
  "icon" TEXT NOT NULL UNIQUE
);
INSERT INTO "MapPlaceType" ("id", "name", "nameUk", "icon") VALUES
  ('workshop', 'Мастерская', 'Майстерня', '🔧'),
  ('shop', 'Магазин', 'Магазин', '🏪'),
  ('meetup', 'Место встречи', 'Місце зустрічі', '👥');

ALTER TABLE "MapPlace" DROP CONSTRAINT "MapPlace_check";
ALTER TABLE "MapPlace" ALTER COLUMN "kind" TYPE TEXT USING "kind"::text;
ALTER TABLE "MapPlace" ADD CONSTRAINT "MapPlace_kind_fkey"
  FOREIGN KEY ("kind") REFERENCES "MapPlaceType" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "MapPlace" ADD CHECK ("state" <> 'approved' OR "kind" <> 'shop' OR "paymentConfirmed");
DROP TYPE "MapPlaceKind";

-- Published meeting landmarks; coordinates are the pins in the respective local rider guides.
-- https://topmoto.pro/ua/locations/obolon
-- https://topmoto.pro/ua/locations/pochtova-ploshcha
-- https://topmoto.pro/ua/locations/lavina-parking
INSERT INTO "MapPlace" ("id", "kind", "title", "address", "description", "region", "lat", "lng", "state")
VALUES
  ('kyiv-meetup-obolon', 'meetup', 'Оболонська набережна · Мажорка', 'Київ, вул. Прирічна, біля будинку 5',
   'Місце зустрічі біля причалу «Оболонь». Орієнтир — поворот Прирічної вулиці біля набережної.', 'Киев и область', 50.512953, 30.514002, 'approved'),
  ('kyiv-meetup-poshtova', 'meetup', 'Поштова площа', 'Київ, Поштова площа',
   'Місце зустрічі на Подолі біля Річкового вокзалу. Мітка вказує на площу.', 'Киев и область', 50.460466, 30.526669, 'approved'),
  ('kyiv-meetup-lavina', 'meetup', 'Паркінг Lavina Mall', 'Київ, вул. Берковецька, 6Д',
   'Місце зустрічі райдерів на відкритій стоянці біля торгового центру.', 'Киев и область', 50.495541, 30.355449, 'approved');

COMMIT;
