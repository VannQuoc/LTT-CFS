ALTER TABLE sessions
  ADD COLUMN previous_hash bytea UNIQUE CHECK (octet_length(previous_hash) = 32),
  ADD COLUMN rotated_at timestamptz,
  ADD COLUMN grace_until timestamptz,
  ADD COLUMN current_token_enc bytea,
  ADD CHECK ((rotated_at IS NULL) = (previous_hash IS NULL)),
  ADD CHECK ((rotated_at IS NULL) = (grace_until IS NULL)),
  ADD CHECK (current_token_enc IS NULL OR grace_until > rotated_at);
CREATE INDEX sessions_refresh_cleanup ON sessions (grace_until, id)
  WHERE current_token_enc IS NOT NULL;

CREATE TABLE session_reuse_alerts (
  family_id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users (id),
  retry_after timestamptz NOT NULL
);
CREATE INDEX session_reuse_alerts_due ON session_reuse_alerts (retry_after, family_id);
