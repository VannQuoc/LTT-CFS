CREATE TABLE email_otps (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  issue_id uuid NOT NULL,
  purpose text NOT NULL CHECK (purpose = 'verify_email'),
  code_hash bytea NOT NULL CHECK (octet_length(code_hash) = 32),
  expires_at timestamptz NOT NULL,
  resend_after timestamptz NOT NULL,
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  used_at timestamptz
);
CREATE INDEX email_otps_retention ON email_otps ((least(expires_at, used_at)));

CREATE TABLE password_resets (
  selector uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash bytea NOT NULL CHECK (octet_length(token_hash) = 32),
  credential_version integer NOT NULL,
  expires_at timestamptz NOT NULL,
  used_at timestamptz
);
CREATE INDEX password_resets_user ON password_resets (user_id);
CREATE INDEX password_resets_retention ON password_resets ((least(expires_at, used_at)));

CREATE TABLE password_reset_requests (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  credential_version integer NOT NULL,
  expires_at timestamptz NOT NULL
);
CREATE INDEX password_reset_requests_expiry ON password_reset_requests (expires_at, user_id);

CREATE TABLE password_changed_alerts (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  retry_after timestamptz NOT NULL
);
CREATE INDEX password_changed_alerts_due ON password_changed_alerts (retry_after, id);

CREATE TABLE credential_request_limits (
  key_hash bytea PRIMARY KEY CHECK (octet_length(key_hash) = 32),
  expires_at timestamptz NOT NULL,
  hits integer NOT NULL CHECK (hits > 0)
);
CREATE INDEX credential_request_limits_expiry ON credential_request_limits (expires_at);
