CREATE TABLE accounts (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  type text NOT NULL CHECK (type IN ('personal', 'school_page', 'group_page', 'confession_page')),
  user_id uuid,
  handle text NOT NULL CHECK (handle ~ '^[a-z0-9]([a-z0-9_.]{1,28}[a-z0-9])$' AND position('..' in handle) = 0),
  display_name text NOT NULL CHECK (char_length(display_name) BETWEEN 1 AND 100),
  bio text NOT NULL DEFAULT '' CHECK (char_length(bio) <= 1000),
  school_id uuid REFERENCES groups (id) ON DELETE SET NULL,
  group_id uuid REFERENCES groups (id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'deactivated')),
  handle_changed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK ((type = 'personal') = (user_id IS NOT NULL)),
  CHECK (type <> 'personal' OR group_id IS NULL)
);
CREATE UNIQUE INDEX accounts_handle_key ON accounts (handle);
CREATE UNIQUE INDEX accounts_personal_user_key ON accounts (user_id) WHERE type = 'personal';

CREATE TABLE handle_reservations (
  handle text PRIMARY KEY,
  account_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  reserved_until timestamptz NOT NULL
);
CREATE INDEX handle_reservations_until_idx ON handle_reservations (reserved_until);

CREATE TABLE account_managers (
  account_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  role text NOT NULL CHECK (role IN ('owner', 'admin', 'editor')),
  added_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (account_id, user_id)
);
CREATE UNIQUE INDEX account_managers_owner_key ON account_managers (account_id) WHERE role = 'owner';
CREATE INDEX account_managers_user_idx ON account_managers (user_id);

CREATE FUNCTION check_account_school() RETURNS trigger
LANGUAGE plpgsql SET search_path = public
AS $$
DECLARE
  school_type text;
BEGIN
  IF NEW.school_id IS NOT NULL THEN
    SELECT type INTO school_type FROM groups WHERE id = NEW.school_id FOR SHARE;
    IF school_type IS DISTINCT FROM 'school' THEN
      RAISE check_violation USING MESSAGE = 'Trường của tài khoản phải là nhóm trường.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER accounts_check_school
BEFORE INSERT OR UPDATE OF school_id ON accounts
FOR EACH ROW EXECUTE FUNCTION check_account_school();

CREATE FUNCTION check_page_manager() RETURNS trigger
LANGUAGE plpgsql SET search_path = public
AS $$
DECLARE
  account_type text;
BEGIN
  SELECT type INTO account_type FROM accounts WHERE id = NEW.account_id FOR SHARE;
  IF account_type = 'personal' THEN
    RAISE check_violation USING MESSAGE = 'Tài khoản cá nhân không có người quản lý trang.';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER account_managers_check_page
BEFORE INSERT OR UPDATE OF account_id ON account_managers
FOR EACH ROW EXECUTE FUNCTION check_page_manager();
