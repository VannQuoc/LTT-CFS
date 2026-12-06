CREATE TABLE erasure_log (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  user_id uuid NOT NULL REFERENCES users (id),
  requested_at timestamptz NOT NULL,
  due_at timestamptz NOT NULL,
  cancelled_at timestamptz,
  erased_at timestamptz,
  CHECK (cancelled_at IS NULL OR erased_at IS NULL)
);
CREATE UNIQUE INDEX erasure_log_open_key ON erasure_log (user_id) WHERE cancelled_at IS NULL AND erased_at IS NULL;
CREATE INDEX erasure_log_due_idx ON erasure_log (due_at) WHERE cancelled_at IS NULL AND erased_at IS NULL;
CREATE INDEX erasure_log_history_idx ON erasure_log (user_id, requested_at DESC);

CREATE TABLE erasure_log_versions (
  user_id uuid PRIMARY KEY REFERENCES users (id),
  version bigint NOT NULL CHECK (version > 0)
);

-- Giữ dấu thu hồi đến khi access token cũ hết hạn, không giữ liên kết tới tài khoản.
CREATE TABLE erased_session_revocations (
  id uuid PRIMARY KEY,
  revoked_at timestamptz NOT NULL
);
CREATE INDEX erased_session_revocations_date_idx ON erased_session_revocations (revoked_at, id);
