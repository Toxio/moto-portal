\getenv app_password APP_DB_PASSWORD
CREATE ROLE la_moto LOGIN PASSWORD :'app_password';
ALTER DATABASE la_moto OWNER TO la_moto;
ALTER SCHEMA public OWNER TO la_moto;
