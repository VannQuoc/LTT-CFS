CREATE TABLE groups (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  type text NOT NULL CHECK (type IN ('school', 'grade', 'class', 'club', 'custom')),
  parent_id uuid,
  school_id uuid NOT NULL,
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 100),
  owner_user_id uuid,
  academic_year text CHECK (academic_year ~ '^[0-9]{4}-[0-9]{4}$'),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (id, school_id),
  CHECK ((type = 'school' AND parent_id IS NULL AND school_id = id)
      OR (type <> 'school' AND parent_id IS NOT NULL)),
  CHECK (academic_year IS NULL OR type = 'class'),
  FOREIGN KEY (parent_id, school_id) REFERENCES groups (id, school_id)
);
CREATE INDEX groups_parent_idx ON groups (parent_id);

CREATE FUNCTION set_school_group_id() RETURNS trigger
LANGUAGE plpgsql SET search_path = public
AS $$
BEGIN
  IF NEW.type = 'school' AND NEW.school_id IS NULL THEN
    NEW.school_id := NEW.id;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER groups_set_school_id
BEFORE INSERT ON groups FOR EACH ROW EXECUTE FUNCTION set_school_group_id();

CREATE FUNCTION check_group_hierarchy() RETURNS trigger
LANGUAGE plpgsql SET search_path = public
AS $$
DECLARE
  parent_type text;
BEGIN
  IF NEW.parent_id = NEW.id THEN
    RAISE check_violation USING MESSAGE = 'Nhóm không thể là nhóm cha của chính mình.';
  END IF;

  IF NEW.parent_id IS NOT NULL THEN
    SELECT type INTO parent_type FROM groups WHERE id = NEW.parent_id FOR SHARE;
    IF parent_type <> 'school' AND (parent_type <> 'grade' OR NEW.type <> 'class') THEN
      RAISE check_violation USING MESSAGE = 'Loại nhóm cha không phù hợp.';
    END IF;
  END IF;

  IF TG_OP = 'UPDATE' AND NEW.type <> OLD.type AND EXISTS (
    SELECT 1 FROM groups WHERE parent_id = OLD.id
      AND NEW.type <> 'school' AND (NEW.type <> 'grade' OR type <> 'class')
  ) THEN
    RAISE check_violation USING MESSAGE = 'Loại nhóm mới không phù hợp với nhóm con hiện tại.';
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER groups_check_hierarchy
BEFORE INSERT OR UPDATE OF parent_id, type ON groups
FOR EACH ROW EXECUTE FUNCTION check_group_hierarchy();

CREATE TABLE spaces (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  group_id uuid NOT NULL REFERENCES groups (id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind ~ '^[a-z][a-z_]{0,31}$'),
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 100),
  position integer NOT NULL DEFAULT 0
);
CREATE UNIQUE INDEX spaces_default_kind_key ON spaces (group_id, kind) WHERE kind IN ('public', 'members', 'announcements');
CREATE INDEX spaces_group_idx ON spaces (group_id);

CREATE TABLE roles (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  group_id uuid NOT NULL REFERENCES groups (id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 100),
  color integer CHECK (color BETWEEN 0 AND 16777215),
  position integer NOT NULL CHECK (position >= 0),
  permissions bigint NOT NULL DEFAULT 0 CHECK (permissions >= 0),
  is_everyone boolean NOT NULL DEFAULT false,
  UNIQUE (id, group_id),
  CHECK (is_everyone = (position = 0)),
  CONSTRAINT roles_position_key UNIQUE (group_id, position) DEFERRABLE INITIALLY IMMEDIATE
);
CREATE UNIQUE INDEX roles_everyone_key ON roles (group_id) WHERE is_everyone;

CREATE TABLE memberships (
  group_id uuid NOT NULL REFERENCES groups (id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'banned')),
  joined_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  timeout_until timestamptz,
  PRIMARY KEY (group_id, user_id)
);
CREATE INDEX memberships_user_idx ON memberships (user_id);

CREATE TABLE member_roles (
  group_id uuid NOT NULL,
  user_id uuid NOT NULL,
  role_id uuid NOT NULL,
  PRIMARY KEY (group_id, user_id, role_id),
  FOREIGN KEY (group_id, user_id) REFERENCES memberships (group_id, user_id) ON DELETE CASCADE,
  FOREIGN KEY (role_id, group_id) REFERENCES roles (id, group_id) ON DELETE CASCADE
);
CREATE INDEX member_roles_role_idx ON member_roles (role_id);

CREATE FUNCTION reject_everyone_assignment() RETURNS trigger
LANGUAGE plpgsql SET search_path = public
AS $$
DECLARE
  implicit_role boolean;
BEGIN
  SELECT is_everyone INTO implicit_role FROM roles
    WHERE id = NEW.role_id AND group_id = NEW.group_id FOR SHARE;
  IF implicit_role THEN
    RAISE check_violation USING MESSAGE = 'Vai trò @everyone được gán ngầm định.';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER member_roles_reject_everyone
BEFORE INSERT OR UPDATE OF role_id, group_id ON member_roles
FOR EACH ROW EXECUTE FUNCTION reject_everyone_assignment();

CREATE TABLE space_overwrites (
  space_id uuid NOT NULL REFERENCES spaces (id) ON DELETE CASCADE,
  target_type text NOT NULL CHECK (target_type IN ('role', 'member')),
  target_id uuid NOT NULL,
  allow bigint NOT NULL DEFAULT 0 CHECK (allow >= 0),
  deny bigint NOT NULL DEFAULT 0 CHECK (deny >= 0),
  CHECK (allow & deny = 0),
  PRIMARY KEY (space_id, target_type, target_id)
);

CREATE FUNCTION delete_role_overwrites() RETURNS trigger
LANGUAGE plpgsql SET search_path = public
AS $$
BEGIN
  DELETE FROM space_overwrites WHERE target_type = 'role' AND target_id = OLD.id;
  RETURN OLD;
END;
$$;

CREATE TRIGGER roles_delete_overwrites
AFTER DELETE ON roles FOR EACH ROW EXECUTE FUNCTION delete_role_overwrites();

CREATE FUNCTION delete_member_overwrites() RETURNS trigger
LANGUAGE plpgsql SET search_path = public
AS $$
BEGIN
  DELETE FROM space_overwrites AS overwrite USING spaces AS space
    WHERE overwrite.space_id = space.id AND space.group_id = OLD.group_id
      AND overwrite.target_type = 'member' AND overwrite.target_id = OLD.user_id;
  RETURN OLD;
END;
$$;

CREATE TRIGGER memberships_delete_overwrites
AFTER DELETE ON memberships FOR EACH ROW EXECUTE FUNCTION delete_member_overwrites();
