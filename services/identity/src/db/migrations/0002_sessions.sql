CREATE TABLE sessions (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users (id),
  family_id uuid NOT NULL,
  current_hash bytea NOT NULL UNIQUE CHECK (octet_length(current_hash) = 32),
  device text NOT NULL CHECK (char_length(device) BETWEEN 1 AND 200),
  created_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL CHECK (expires_at > created_at),
  revoked_at timestamptz
);
CREATE INDEX sessions_active_by_user ON sessions (user_id, created_at, id)
  WHERE revoked_at IS NULL;
CREATE INDEX sessions_by_family ON sessions (family_id);
CREATE INDEX sessions_revoked_at ON sessions (revoked_at, id)
  WHERE revoked_at IS NOT NULL;

CREATE TABLE outbox (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  event_id uuid NOT NULL UNIQUE,
  subject text NOT NULL,
  envelope jsonb NOT NULL,
  trace jsonb NOT NULL,
  published_at timestamptz,
  retry_after timestamptz
);
CREATE INDEX outbox_pending ON outbox (id) WHERE published_at IS NULL;
