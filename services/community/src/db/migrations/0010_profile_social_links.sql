CREATE TABLE profile_social_links (
  account_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  position smallint NOT NULL CHECK (position >= 0),
  platform text NOT NULL,
  url text NOT NULL,
  visible boolean NOT NULL,
  PRIMARY KEY (account_id, position)
);
