CREATE TABLE oauth_identities (
  provider text NOT NULL,
  subject text NOT NULL,
  user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  PRIMARY KEY (provider, subject),
  UNIQUE (user_id, provider)
);

CREATE TABLE google_flows (
  state_hash bytea PRIMARY KEY,
  browser_hash bytea NOT NULL,
  nonce text NOT NULL,
  verifier text NOT NULL,
  link_session_id uuid REFERENCES sessions (id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);
CREATE INDEX google_flows_expiry ON google_flows (expires_at);

CREATE TABLE mfa_factors (
  user_id uuid PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind = 'totp'),
  secret_enc bytea NOT NULL,
  digits integer NOT NULL CHECK (digits BETWEEN 6 AND 8),
  period_seconds integer NOT NULL CHECK (period_seconds > 0),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  enrollment_session_id uuid REFERENCES sessions (id) ON DELETE CASCADE,
  enrollment_expires_at timestamptz,
  last_counter bigint,
  last_used_at timestamptz,
  CHECK ((enrollment_session_id IS NULL) = (enrollment_expires_at IS NULL))
);

CREATE TABLE mfa_recovery_codes (
  user_id uuid NOT NULL REFERENCES mfa_factors (user_id) ON DELETE CASCADE,
  code_hash bytea NOT NULL,
  used_at timestamptz,
  PRIMARY KEY (user_id, code_hash)
);

ALTER TABLE sessions ADD COLUMN mfa_verified_at timestamptz;
