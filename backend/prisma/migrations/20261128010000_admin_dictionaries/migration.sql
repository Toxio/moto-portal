BEGIN;
ALTER TABLE "MotorcycleBrand" ADD COLUMN id TEXT;
UPDATE "MotorcycleBrand" SET id = gen_random_uuid()::text;
ALTER TABLE "MotorcycleBrand" DROP CONSTRAINT "MotorcycleBrand_pkey", ADD PRIMARY KEY (id), ADD UNIQUE(name);
CREATE TABLE "MotorcycleType" (id TEXT PRIMARY KEY, label TEXT NOT NULL UNIQUE, "imageUrl" TEXT NOT NULL);
INSERT INTO "MotorcycleType" VALUES
('sport', 'Спортбайки', '/categories/sport.jpg'),
('chopper', 'Чопперы', 'https://japanlife-moto.ru/upload/resize_cache/webp/iblock/234/qnaqmqp8grerh62zg2b70nu0y4129tzd.webp'),
('touring', 'Туристы', 'https://static.wixstatic.com/media/720c00_8cb6740020244a23b94f5c9505f0b3b5~mv2.jpg/v1/fill/w_1103,h_675,al_c,q_85,enc_avif,quality_auto/720c00_8cb6740020244a23b94f5c9505f0b3b5~mv2.jpg'),
('cruiser', 'Круизеры', 'https://images.unsplash.com/photo-1558981000-f294a6ed32b2?w=320&q=80'),
('enduro', 'Эндуро / Кросс', 'https://hyperlook.ru/upload/iblock/5db/lrxbhf9y6vc50olhl9memi4npzi31bvp.jpg'),
('retro', 'Ретро', 'https://carakoom.com/data/wall/787/640b66f9_medium.jpg');
ALTER TABLE listings ALTER COLUMN category TYPE TEXT USING category::text;
COMMIT;
