CREATE TABLE reactions (
  target_type text NOT NULL CHECK (target_type IN ('post', 'comment')),
  target_id uuid NOT NULL,
  user_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind ~ '^[a-z][a-z_]{0,31}$'),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (target_type, target_id, user_id)
);

CREATE INDEX reactions_count_idx ON reactions (target_type, target_id, kind);
CREATE INDEX reactions_user_idx ON reactions (user_id);

CREATE FUNCTION delete_target_reactions() RETURNS trigger
LANGUAGE plpgsql SET search_path = public
AS $$
BEGIN
  DELETE FROM reactions WHERE target_type = TG_ARGV[0] AND target_id = OLD.id;
  RETURN OLD;
END;
$$;

CREATE TRIGGER posts_delete_reactions
AFTER DELETE ON posts FOR EACH ROW EXECUTE FUNCTION delete_target_reactions('post');

CREATE TRIGGER comments_delete_reactions
AFTER DELETE ON comments FOR EACH ROW EXECUTE FUNCTION delete_target_reactions('comment');
