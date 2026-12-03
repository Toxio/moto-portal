-- Landmark: https://kyivregiontours.gov.ua/places/naberezna-cajka
-- Promenade pier pin: https://numotamo.com/uk/venue/vyshgorodskaja-naberezhnaja
INSERT INTO "MapPlace" (
  "id", "kind", "state", "region", "lat", "lng", "title", "titleUk",
  "address", "addressUk", "description", "descriptionUk"
) VALUES (
  'vyshhorod-meetup-chaika', 'meetup', 'approved', 'Киев и область', 50.592152, 30.500723,
  'Набережная «Чайка»', 'Набережна «Чайка»',
  'Вышгород, ул. Набережная', 'Вишгород, вул. Набережна',
  'Место встреч мотоциклистов на городской набережной. Ориентир — прогулочный причал. Перед поездкой уточните доступ на набережную.',
  'Місце зустрічей мотоциклістів на міській набережній. Орієнтир — прогулянковий причал. Перед поїздкою уточніть доступ до набережної.'
) ON CONFLICT ("id") DO NOTHING;
