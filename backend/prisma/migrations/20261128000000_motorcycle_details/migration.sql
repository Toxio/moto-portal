ALTER TABLE "listings" ADD COLUMN "motorcycle" JSONB;
CREATE TABLE "MotorcycleBrand" ("name" TEXT PRIMARY KEY);
INSERT INTO "MotorcycleBrand" VALUES ('Aprilia'), ('Benelli'), ('BMW'), ('Bajaj'), ('BRP'), ('CFMOTO'), ('Днепр'), ('Ducati'), ('Geon'), ('Harley-Davidson'), ('Honda'), ('Husqvarna'), ('Indian'), ('Jawa'), ('Kawasaki'), ('Kovi'), ('KTM'), ('Lifan'), ('Loncin'), ('Moto Guzzi'), ('Piaggio'), ('Royal Enfield'), ('Suzuki'), ('Triumph'), ('Viper'), ('Yamaha'), ('Zero');
INSERT INTO "MotorcycleBrand" SELECT DISTINCT brand FROM "listings" WHERE brand IS NOT NULL ON CONFLICT DO NOTHING;
