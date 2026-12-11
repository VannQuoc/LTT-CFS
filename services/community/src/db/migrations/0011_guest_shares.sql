CREATE TABLE guest_shares (
  token_hash bytea PRIMARY KEY,
  owner_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  target jsonb NOT NULL,
  expires_at timestamptz NOT NULL
);
CREATE INDEX guest_shares_owner ON guest_shares (owner_id);
CREATE INDEX guest_shares_expiry ON guest_shares (expires_at);
