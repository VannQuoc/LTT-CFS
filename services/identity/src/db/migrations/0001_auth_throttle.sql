CREATE TABLE auth_throttle (
  scope text NOT NULL CHECK (scope IN ('account', 'source')),
  key_hash bytea NOT NULL,
  window_start timestamptz NOT NULL,
  failures integer NOT NULL CHECK (failures > 0),
  blocked_until timestamptz,
  PRIMARY KEY (scope, key_hash)
);

CREATE INDEX auth_throttle_window_start_idx
  ON auth_throttle (window_start);
