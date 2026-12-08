ALTER TABLE posts
  ADD COLUMN scope_type text CHECK (scope_type IN ('school', 'group')),
  ADD COLUMN scope_id uuid,
  ADD CONSTRAINT posts_moderation_scope CHECK ((scope_type IS NULL) = (scope_id IS NULL)),
  ADD COLUMN expires_at timestamptz,
  ADD COLUMN withdrawn_at timestamptz,
  ADD COLUMN erased_at timestamptz,
  ADD COLUMN moderation_hidden_at timestamptz,
  ADD COLUMN moderation_removed_at timestamptz,
  ADD COLUMN moderation_case_id uuid,
  ADD COLUMN revision integer NOT NULL DEFAULT 1 CHECK (revision > 0);

ALTER TABLE posts DROP CONSTRAINT posts_identity_split;
ALTER TABLE posts ADD CONSTRAINT posts_identity_split CHECK (
  (anonymous AND author_id = '00000000-0000-0000-0000-000000000000'::uuid
    AND public_id IS NOT NULL AND uuid_extract_version(public_id) IS NOT DISTINCT FROM 4)
  OR (NOT anonymous AND public_id IS NULL AND
    ((erased_at IS NULL AND author_id <> '00000000-0000-0000-0000-000000000000'::uuid)
      OR (erased_at IS NOT NULL AND status = 'hidden' AND author_id = '00000000-0000-0000-0000-000000000000'::uuid)))
);

ALTER TABLE comments
  ADD COLUMN withdrawn_at timestamptz,
  ADD COLUMN moderation_hidden_at timestamptz,
  ADD COLUMN moderation_removed_at timestamptz,
  ADD COLUMN moderation_case_id uuid,
  ADD COLUMN revision integer NOT NULL DEFAULT 1 CHECK (revision > 0);

CREATE TABLE content_versions (
  target_type text NOT NULL,
  target_id uuid NOT NULL,
  version integer NOT NULL,
  body text NOT NULL,
  PRIMARY KEY (target_type, target_id, version)
);

CREATE FUNCTION preserve_content_revision() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    DELETE FROM content_versions WHERE target_type = TG_ARGV[0] AND target_id = OLD.id;
    RETURN OLD;
  END IF;
  IF NEW.body IS DISTINCT FROM OLD.body THEN
    INSERT INTO content_versions VALUES (TG_ARGV[0], OLD.id, OLD.revision, OLD.body);
    NEW.revision := OLD.revision + 1;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER posts_body_revision BEFORE UPDATE OF body ON posts
FOR EACH ROW EXECUTE FUNCTION preserve_content_revision('post');
CREATE TRIGGER comments_body_revision BEFORE UPDATE OF body ON comments
FOR EACH ROW EXECUTE FUNCTION preserve_content_revision('comment');
CREATE TRIGGER posts_delete_revisions AFTER DELETE ON posts
FOR EACH ROW EXECUTE FUNCTION preserve_content_revision('post');
CREATE TRIGGER comments_delete_revisions AFTER DELETE ON comments
FOR EACH ROW EXECUTE FUNCTION preserve_content_revision('comment');

CREATE TABLE content_holds (
  case_id uuid PRIMARY KEY,
  target_type text NOT NULL CHECK (target_type IN ('post', 'comment')),
  target_id uuid NOT NULL,
  post_id uuid NOT NULL REFERENCES posts(id) ON DELETE RESTRICT,
  pinned_version integer NOT NULL,
  body text NOT NULL,
  anonymous boolean NOT NULL,
  scope_type text,
  scope_id uuid,
  reach integer NOT NULL,
  released_at timestamptz,
  purge_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX content_holds_post ON content_holds (post_id);
CREATE INDEX content_holds_purge ON content_holds (purge_at) WHERE purge_at IS NOT NULL;
CREATE INDEX posts_ephemeral_purge ON posts (expires_at) WHERE expires_at IS NOT NULL;

CREATE TABLE content_moderation_operations (
  case_id uuid NOT NULL,
  id uuid NOT NULL,
  applied boolean NOT NULL,
  mode text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (case_id, id, mode)
);
CREATE INDEX content_moderation_operations_retention ON content_moderation_operations(created_at);
