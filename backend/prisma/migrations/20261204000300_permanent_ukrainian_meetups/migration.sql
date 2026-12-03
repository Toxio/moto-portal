-- Public rider landmarks and venues. Keep the existing meetup type and its admin-selected icon.
INSERT INTO "MapPlace" (
  "id", "kind", "state", "region", "lat", "lng", "title", "titleUk",
  "address", "addressUk", "description", "descriptionUk", "website"
)
VALUES
  -- The local rider guide supplies both the venue description and its map pin.
  -- https://topmoto.pro/ua/locations/bikebox
  ('kyiv-meetup-bike-box', 'meetup', 'approved', 'Киев и область', 50.497465, 30.543301,
   'Bike Box · X-Park', 'Bike Box · X-Park',
   'Киев, парк Муромец, X-Park', 'Київ, парк Муромець, X-Park',
   'Место встреч мотоциклистов на территории парка. Ориентир — площадка Bike Box.',
   'Місце зустрічей мотоциклістів на території парку. Орієнтир — майданчик Bike Box.', ''),
  -- The pin marks the pier landmark, not a motorcycle parking space.
  -- https://nashemisto.dp.ua/2025/11/25/kovanyi-kin-na-festyvalnomu-prychali-u-dnipri-koly-z-iavyvsia-ta-shcho-symvolizuie/
  -- https://discover.ua/locations/art-obiekt-kulya-bazhan
  ('dnipro-meetup-festival-pier', 'meetup', 'approved', 'Другой регион', 48.466641, 35.066447,
   'Фестивальный причал', 'Фестивальний причал',
   'Днепр, Сичеславская набережная', 'Дніпро, Січеславська Набережна',
   'На этом причале встречаются днепровские мотоциклисты. Метка указывает на «Шар желаний» на набережной.',
   'На цьому причалі зустрічаються дніпровські мотоциклісти. Позначка вказує на «Кулю бажань» на набережній.', ''),
  -- The founder describes the pub as a meeting place for local and visiting riders.
  -- https://wz.lviv.ua/interview/400760-mij-najtsinnishij-mototsikl-dnipro-z-eskortu-genseka-tsk-kprs-brezhneva
  -- https://maps.visicom.ua/i/POI1W28CAPL
  ('uzhhorod-meetup-red-bulls', 'meetup', 'approved', 'Другой регион', 48.630427, 22.276754,
   'Мотопаб Red Bulls', 'Мотопаб Red Bulls',
   'Ужгород, ул. Национальной гвардии, 25', 'Ужгород, вул. Національної гвардії, 25',
   'Байкерский паб, созданный для встреч местных мотоциклистов и путешественников.',
   'Байкерський паб, створений для зустрічей місцевих мотоциклістів і мандрівників.', ''),
  -- The club publishes a visitor map and describes its recurring gatherings.
  -- https://baduncles.com.ua/index-en.html
  ('chernivtsi-meetup-bad-uncles', 'meetup', 'approved', 'Другой регион', 48.285186, 25.9572334,
   'Клубный дом Bad Uncles MC', 'Клубний дім Bad Uncles MC',
   'Черновцы, возле ул. Герцена, 93', 'Чернівці, поблизу вул. Герцена, 93',
   'Дом буковинского мотоклуба Bad Uncles MC. Чтобы договориться о визите, свяжитесь с клубом через его сайт.',
   'Дім буковинського мотоклубу Bad Uncles MC. Щоб домовитися про візит, зв’яжіться з клубом через його сайт.',
   'https://baduncles.com.ua/')
ON CONFLICT ("id") DO NOTHING;
