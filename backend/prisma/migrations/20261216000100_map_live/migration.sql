BEGIN;

-- Only the listener sees both positions. Each socket receives its own viewport's changes.
CREATE FUNCTION map_live_point(p map_presence) RETURNS jsonb
LANGUAGE sql STABLE STRICT AS $$
  SELECT jsonb_build_object('lat', p.lat, 'lng', p.lng, 'region', p.region,
    'seenAt', p."seenAt", 'sosUntil', p."sosUntil", 'sosOnly', p."sosOnly")
$$;

CREATE FUNCTION notify_map_live() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  moved boolean := false;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    moved := (NEW.region, NEW."bikeType", NEW.km, NEW."kmDay", NEW."sosReason", NEW."sosUntil", NEW."sosOnly")
      IS NOT DISTINCT FROM
      (OLD.region, OLD."bikeType", OLD.km, OLD."kmDay", OLD."sosReason", OLD."sosUntil", OLD."sosOnly");
  END IF;
  PERFORM pg_notify('la_moto_map_live', jsonb_build_object(
    'id', COALESCE(NEW."userId", OLD."userId"), 'positionOnly', moved,
    'before', map_live_point(OLD), 'after', map_live_point(NEW))::text);
  RETURN NULL;
END $$;
CREATE TRIGGER map_live_change AFTER INSERT OR UPDATE OR DELETE ON map_presence
FOR EACH ROW EXECUTE FUNCTION notify_map_live();

CREATE FUNCTION notify_map_profile() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  rider text;
  point jsonb;
BEGIN
  IF TG_TABLE_NAME = 'users' THEN rider := NEW.id;
  ELSE rider := COALESCE(NEW."userId", OLD."userId");
  END IF;
  SELECT map_live_point(p) INTO point FROM map_presence p WHERE p."userId" = rider;
  IF point IS NOT NULL THEN
    PERFORM pg_notify('la_moto_map_live', jsonb_build_object('id', rider, 'after', point)::text);
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER map_live_profile AFTER UPDATE OF nickname, city, "bikeIcon", "useAvatarOnMap", "allowMapMessages" ON users
FOR EACH ROW WHEN ((NEW.nickname, NEW.city, NEW."bikeIcon", NEW."useAvatarOnMap", NEW."allowMapMessages")
  IS DISTINCT FROM (OLD.nickname, OLD.city, OLD."bikeIcon", OLD."useAvatarOnMap", OLD."allowMapMessages"))
EXECUTE FUNCTION notify_map_profile();
CREATE TRIGGER map_live_avatar AFTER INSERT OR UPDATE OR DELETE ON profile_avatars
FOR EACH ROW EXECUTE FUNCTION notify_map_profile();
COMMIT;
