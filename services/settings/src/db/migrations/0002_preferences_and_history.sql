CREATE TABLE user_prefs (
  user_id uuid PRIMARY KEY,
  values jsonb NOT NULL CHECK (jsonb_typeof(values) = 'object'),
  version integer NOT NULL CHECK (version > 0),
  kv_synced_version integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE erased_users (user_id uuid PRIMARY KEY);

CREATE TABLE inbox (
  consumer text NOT NULL,
  event_id uuid NOT NULL,
  processed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (consumer, event_id)
);

ALTER TABLE settings_history ADD COLUMN id bigint GENERATED ALWAYS AS IDENTITY;
CREATE INDEX settings_history_scope_cursor ON settings_history (scope_type, scope_id, id DESC);
