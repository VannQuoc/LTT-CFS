CREATE TABLE config_values (
  key text NOT NULL,
  scope_type text NOT NULL CHECK (scope_type IN ('platform', 'school')),
  scope_id text NOT NULL,
  value jsonb,
  deleted boolean NOT NULL,
  version integer NOT NULL CHECK (version > 0),
  kv_synced_version integer NOT NULL DEFAULT 0,
  updated_by uuid NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (key, scope_type, scope_id),
  CHECK ((scope_type = 'platform') = (scope_id = ''))
);

CREATE TABLE feature_values (
  LIKE config_values INCLUDING DEFAULTS INCLUDING INDEXES,
  locked boolean NOT NULL,
  CHECK (scope_type IN ('platform', 'school', 'group')),
  CHECK ((scope_type = 'platform') = (scope_id = ''))
);

CREATE TABLE settings_history (
  layer text NOT NULL,
  key text NOT NULL,
  scope_type text NOT NULL,
  scope_id text NOT NULL,
  version integer NOT NULL,
  old_value jsonb,
  new_value jsonb,
  old_locked boolean NOT NULL,
  new_locked boolean NOT NULL,
  deleted boolean NOT NULL,
  actor_id uuid NOT NULL,
  reason text,
  request_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (layer, key, scope_type, scope_id, version)
);

CREATE TABLE outbox (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  event_id uuid NOT NULL UNIQUE,
  subject text NOT NULL,
  envelope jsonb NOT NULL,
  trace jsonb NOT NULL,
  published_at timestamptz
);
CREATE INDEX outbox_pending ON outbox (id) WHERE published_at IS NULL;
