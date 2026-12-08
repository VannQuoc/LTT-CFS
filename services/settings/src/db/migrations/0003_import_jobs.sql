CREATE TABLE import_jobs (
  id uuid PRIMARY KEY,
  file_hash text NOT NULL CHECK (file_hash ~ '^[a-f0-9]{64}$'),
  diff jsonb NOT NULL CHECK (jsonb_typeof(diff) = 'array'),
  status text NOT NULL CHECK (status IN ('pending', 'applied')),
  actor_id uuid NOT NULL,
  scope_type text NOT NULL CHECK (scope_type IN ('platform', 'school', 'group')),
  scope_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  applied_at timestamptz,
  CHECK ((scope_type = 'platform') = (scope_id IS NULL)),
  CHECK ((status = 'applied') = (applied_at IS NOT NULL))
);
