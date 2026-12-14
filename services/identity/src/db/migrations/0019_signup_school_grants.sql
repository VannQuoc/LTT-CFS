CREATE TABLE pending_signup_school_grants (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  issuer_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  school_id uuid NOT NULL
);

CREATE INDEX pending_signup_school_grants_issuer ON pending_signup_school_grants (issuer_id);
