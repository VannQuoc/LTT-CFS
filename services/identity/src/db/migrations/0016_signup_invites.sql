CREATE TABLE signup_invites (
  code_hash bytea PRIMARY KEY,
  issuer_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  school_id uuid NOT NULL,
  expires_at timestamptz NOT NULL,
  redeemed_at timestamptz
);
CREATE INDEX signup_invites_issuer_expiry ON signup_invites (issuer_id, expires_at);
CREATE INDEX signup_invites_school_expiry ON signup_invites (school_id, expires_at);
CREATE INDEX signup_invites_expiry ON signup_invites (expires_at);
