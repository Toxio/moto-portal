BEGIN;

-- PostgreSQL delivers NOTIFY only after commit, including for writes on another API instance.
CREATE FUNCTION notify_chat_live() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  recipients text[] := ARRAY[]::text[];
  kind text := 'change';
BEGIN
  IF TG_OP = 'INSERT' THEN
    recipients := ARRAY[NEW."buyerId"];
    IF NEW."messageCount" > 0 THEN recipients := recipients || NEW."sellerId"; END IF;
  ELSIF NEW.revision <> OLD.revision THEN
    recipients := ARRAY[NEW."buyerId", NEW."sellerId"];
  ELSE
    kind := 'read';
    IF NEW."buyerReadThrough" <> OLD."buyerReadThrough" THEN recipients := recipients || NEW."buyerId"; END IF;
    IF NEW."sellerReadThrough" <> OLD."sellerReadThrough" THEN recipients := recipients || NEW."sellerId"; END IF;
  END IF;
  IF cardinality(recipients) > 0 THEN
    PERFORM pg_notify('la_moto_chat_live', json_build_object('users', recipients, 'chatId', NEW.id, 'kind', kind)::text);
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER chat_live_change AFTER INSERT OR UPDATE ON listing_chats
FOR EACH ROW EXECUTE FUNCTION notify_chat_live();

CREATE FUNCTION revoke_chat_live() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_notify('la_moto_chat_live', json_build_object('users', ARRAY[OLD."userId"], 'revoked', OLD.id)::text);
  RETURN NULL;
END $$;
CREATE TRIGGER chat_live_logout AFTER DELETE ON sessions
FOR EACH ROW EXECUTE FUNCTION revoke_chat_live();

COMMIT;
