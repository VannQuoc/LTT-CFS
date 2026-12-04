CREATE TABLE anonymous_authorship (
  content_type text NOT NULL CHECK (content_type IN ('post')),
  content_id uuid NOT NULL,
  user_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (content_type, content_id)
);

CREATE INDEX anonymous_authorship_user_idx ON anonymous_authorship (user_id, content_type);

ALTER TABLE posts ADD COLUMN public_id uuid;

CREATE FUNCTION split_post_identity() RETURNS trigger
LANGUAGE plpgsql SET search_path = public
AS $$
BEGIN
  IF NEW.anonymous THEN
    IF NEW.author_id <> '00000000-0000-0000-0000-000000000000'::uuid THEN
      INSERT INTO anonymous_authorship (content_type, content_id, user_id)
      VALUES ('post', NEW.id, NEW.author_id)
      ON CONFLICT (content_type, content_id) DO NOTHING;
      NEW.author_id := '00000000-0000-0000-0000-000000000000'::uuid;
    END IF;
    IF NEW.public_id IS NULL THEN
      NEW.public_id := gen_random_uuid();
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER posts_split_identity
BEFORE INSERT OR UPDATE OF author_id, anonymous, public_id ON posts
FOR EACH ROW EXECUTE FUNCTION split_post_identity();

CREATE FUNCTION delete_post_authorship() RETURNS trigger
LANGUAGE plpgsql SET search_path = public
AS $$
BEGIN
  DELETE FROM anonymous_authorship WHERE content_type = 'post' AND content_id = OLD.id;
  RETURN OLD;
END;
$$;

CREATE TRIGGER posts_delete_authorship
AFTER DELETE ON posts FOR EACH ROW EXECUTE FUNCTION delete_post_authorship();

INSERT INTO anonymous_authorship (content_type, content_id, user_id)
SELECT 'post', id, author_id FROM posts
WHERE anonymous AND author_id <> '00000000-0000-0000-0000-000000000000'::uuid
ON CONFLICT (content_type, content_id) DO NOTHING;

UPDATE posts SET public_id = gen_random_uuid(),
  author_id = '00000000-0000-0000-0000-000000000000'::uuid
WHERE anonymous;

CREATE UNIQUE INDEX posts_public_id_key ON posts (public_id) WHERE public_id IS NOT NULL;

ALTER TABLE posts ADD CONSTRAINT posts_identity_split CHECK (
  (anonymous AND author_id = '00000000-0000-0000-0000-000000000000'::uuid
    AND public_id IS NOT NULL AND uuid_extract_version(public_id) IS NOT DISTINCT FROM 4)
  OR (NOT anonymous AND author_id <> '00000000-0000-0000-0000-000000000000'::uuid
    AND public_id IS NULL)
);
