CREATE TABLE follows (
  follower_user_id uuid NOT NULL,
  account_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  status text NOT NULL CHECK (status IN ('active', 'pending')),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  approved_at timestamptz,
  PRIMARY KEY (follower_user_id, account_id),
  CHECK ((status = 'active') = (approved_at IS NOT NULL))
);
CREATE INDEX follows_account_idx ON follows (account_id, status, follower_user_id);

CREATE TABLE friend_requests (
  from_user_id uuid NOT NULL,
  to_user_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (from_user_id, to_user_id),
  CHECK (from_user_id <> to_user_id)
);
CREATE INDEX friend_requests_to_idx ON friend_requests (to_user_id, created_at);

CREATE TABLE friendships (
  user_low uuid NOT NULL,
  user_high uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (user_low, user_high),
  CHECK (user_low < user_high)
);
CREATE INDEX friendships_high_idx ON friendships (user_high, user_low);

CREATE TABLE blocks (
  blocker_user_id uuid NOT NULL,
  blocked_user_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (blocker_user_id, blocked_user_id),
  CHECK (blocker_user_id <> blocked_user_id)
);
CREATE INDEX blocks_blocked_idx ON blocks (blocked_user_id, blocker_user_id);

CREATE TABLE mutes (
  muter_user_id uuid NOT NULL,
  account_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (muter_user_id, account_id)
);

CREATE FUNCTION check_follow_target() RETURNS trigger
LANGUAGE plpgsql SET search_path = public
AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM accounts
    WHERE id = NEW.account_id AND user_id = NEW.follower_user_id
  ) THEN
    RAISE check_violation USING MESSAGE = 'Tài khoản cá nhân không thể tự theo dõi.';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER follows_check_target
BEFORE INSERT OR UPDATE OF follower_user_id, account_id ON follows
FOR EACH ROW EXECUTE FUNCTION check_follow_target();
