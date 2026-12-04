ALTER TABLE anonymous_authorship DROP CONSTRAINT anonymous_authorship_content_type_check;
ALTER TABLE anonymous_authorship ADD CONSTRAINT anonymous_authorship_content_type_check
  CHECK (content_type IN ('post', 'comment'));

CREATE TABLE confession_aliases (
  post_id uuid NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  alias_number integer NOT NULL CHECK (alias_number >= 1),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (post_id, user_id),
  UNIQUE (post_id, alias_number)
);

CREATE TABLE comments (
  id uuid PRIMARY KEY DEFAULT uuidv7() CHECK (uuid_extract_version(id) IS NOT DISTINCT FROM 7),
  public_id uuid,
  post_id uuid NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  parent_id uuid REFERENCES comments(id) ON DELETE CASCADE,
  reply_to_id uuid REFERENCES comments(id) ON DELETE SET NULL,
  author_id uuid,
  author_display_name text,
  anonymous boolean NOT NULL,
  anonymous_label text CHECK (anonymous_label IN ('post_author', 'alias')),
  alias_number integer CHECK (alias_number >= 1),
  body text NOT NULL,
  status text NOT NULL DEFAULT 'visible' CHECK (status IN ('visible', 'hidden', 'removed')),
  created_at timestamptz NOT NULL DEFAULT date_trunc('milliseconds', clock_timestamp()),
  hidden_at timestamptz,
  hidden_by uuid,
  CHECK (
    (anonymous AND author_id IS NULL AND author_display_name IS NULL
      AND public_id IS NOT NULL AND uuid_extract_version(public_id) IS NOT DISTINCT FROM 4
      AND anonymous_label IS NOT NULL)
    OR (NOT anonymous AND author_id IS NOT NULL AND public_id IS NULL
      AND anonymous_label IS NULL AND alias_number IS NULL
      AND (status = 'removed' OR author_display_name IS NOT NULL))
  ),
  CHECK ((anonymous_label IS NOT DISTINCT FROM 'alias') = (alias_number IS NOT NULL)),
  CHECK (
    (status = 'hidden' AND hidden_at IS NOT NULL AND hidden_by IS NOT NULL)
    OR (status IN ('visible', 'removed') AND hidden_at IS NULL AND hidden_by IS NULL)
  ),
  CHECK ((status = 'removed' AND body = '') OR (status <> 'removed' AND length(body) > 0)),
  CHECK (parent_id <> id)
);

CREATE UNIQUE INDEX comments_public_id_key ON comments (public_id) WHERE public_id IS NOT NULL;
CREATE INDEX comments_top_idx ON comments (post_id, created_at, id) WHERE parent_id IS NULL;
CREATE INDEX comments_reply_idx ON comments (parent_id, created_at, id) WHERE parent_id IS NOT NULL;
CREATE INDEX comments_author_idx ON comments (author_id) WHERE author_id IS NOT NULL;
CREATE INDEX comments_post_idx ON comments (post_id);
CREATE INDEX comments_reply_to_idx ON comments (reply_to_id) WHERE reply_to_id IS NOT NULL;

CREATE FUNCTION delete_comment_authorship() RETURNS trigger
LANGUAGE plpgsql SET search_path = public
AS $$
BEGIN
  DELETE FROM anonymous_authorship WHERE content_type = 'comment' AND content_id = OLD.id;
  RETURN OLD;
END;
$$;

CREATE TRIGGER comments_delete_authorship
AFTER DELETE ON comments FOR EACH ROW EXECUTE FUNCTION delete_comment_authorship();
