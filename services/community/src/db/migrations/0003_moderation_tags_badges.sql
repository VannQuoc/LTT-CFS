CREATE TABLE tags (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  group_id uuid NOT NULL REFERENCES groups (id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 50),
  self_assignable boolean NOT NULL DEFAULT false,
  UNIQUE (id, group_id),
  UNIQUE (group_id, name)
);
CREATE TABLE member_tags (
  group_id uuid NOT NULL,
  user_id uuid NOT NULL,
  tag_id uuid NOT NULL,
  PRIMARY KEY (group_id, user_id, tag_id),
  FOREIGN KEY (group_id, user_id) REFERENCES memberships (group_id, user_id) ON DELETE CASCADE,
  FOREIGN KEY (tag_id, group_id) REFERENCES tags (id, group_id) ON DELETE CASCADE
);
CREATE INDEX member_tags_tag_idx ON member_tags (tag_id);
CREATE TABLE account_badges (
  account_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('official_school_page', 'official_group_page', 'official_confession_page')),
  issuer_group_id uuid REFERENCES groups (id) ON DELETE CASCADE,
  granted_by uuid NOT NULL,
  granted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (account_id, kind)
);
CREATE TABLE group_audit_log (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  group_id uuid NOT NULL REFERENCES groups (id) ON DELETE CASCADE,
  actor_user_id uuid NOT NULL,
  action text NOT NULL CHECK (action ~ '^[a-z][a-z_.]{0,63}$'),
  target_type text NOT NULL CHECK (target_type IN ('role', 'member', 'space', 'overwrite', 'tag', 'badge')),
  target_id uuid NOT NULL,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX group_audit_log_group_idx ON group_audit_log (group_id, id DESC);

CREATE TRIGGER account_badges_check_page
BEFORE INSERT OR UPDATE OF account_id ON account_badges
FOR EACH ROW EXECUTE FUNCTION check_page_manager();

CREATE FUNCTION clear_banned_timeout() RETURNS trigger
LANGUAGE plpgsql SET search_path = public
AS $$
BEGIN
  NEW.timeout_until := NULL;
  RETURN NEW;
END;
$$;

CREATE TRIGGER memberships_clear_banned_timeout
BEFORE INSERT OR UPDATE ON memberships FOR EACH ROW
WHEN (NEW.status = 'banned') EXECUTE FUNCTION clear_banned_timeout();

CREATE FUNCTION clear_banned_assignments() RETURNS trigger
LANGUAGE plpgsql SET search_path = public
AS $$
BEGIN
  DELETE FROM member_roles WHERE group_id = NEW.group_id AND user_id = NEW.user_id;
  DELETE FROM member_tags WHERE group_id = NEW.group_id AND user_id = NEW.user_id;
  RETURN NEW;
END;
$$;

CREATE TRIGGER memberships_clear_banned_assignments
AFTER UPDATE OF status ON memberships FOR EACH ROW
WHEN (NEW.status = 'banned' AND OLD.status IS DISTINCT FROM NEW.status)
EXECUTE FUNCTION clear_banned_assignments();
