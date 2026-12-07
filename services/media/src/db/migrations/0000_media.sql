CREATE TABLE storage_pools (
  id text PRIMARY KEY,
  provider text NOT NULL DEFAULT 'r2',
  capacity_bytes bigint,
  used_bytes bigint NOT NULL DEFAULT 0,
  state text NOT NULL DEFAULT 'active'
);
INSERT INTO storage_pools(id) VALUES ('private'), ('public');

CREATE TABLE media_assets (
  id uuid PRIMARY KEY,
  owner_account_id uuid,
  purpose text NOT NULL,
  pool_id text NOT NULL REFERENCES storage_pools(id),
  object_key text NOT NULL UNIQUE,
  content_hash text,
  phash text,
  sensitivity text NOT NULL DEFAULT 'none' CHECK (sensitivity IN ('none','sensitive','restricted')),
  sensitivity_source text,
  scan_status text NOT NULL DEFAULT 'pending' CHECK (scan_status IN ('pending','done','failed','skipped')),
  scan_score real,
  variants jsonb NOT NULL DEFAULT '[]',
  blurhash text,
  upload_etag text,
  status text NOT NULL CHECK (status IN ('ticket','queued','ready','rejected','deleted')),
  target_id uuid,
  ref_count smallint GENERATED ALWAYS AS (CASE WHEN target_id IS NULL THEN 0 ELSE 1 END) STORED,
  published_at timestamptz,
  publication_revision integer NOT NULL DEFAULT 0,
  hidden boolean NOT NULL DEFAULT false,
  expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX media_owner ON media_assets(owner_account_id);
CREATE INDEX media_target ON media_assets(target_id);

CREATE TABLE upload_tickets (
  id uuid PRIMARY KEY REFERENCES media_assets(id),
  owner_account_id uuid NOT NULL,
  purpose text NOT NULL,
  object_key text NOT NULL UNIQUE,
  max_bytes integer NOT NULL,
  content_type text NOT NULL,
  expires_at timestamptz NOT NULL,
  status text NOT NULL CHECK(status IN ('open','used'))
);
CREATE TABLE media_blocklist (
  content_hash text PRIMARY KEY,
  phash text,
  reason text NOT NULL,
  case_id uuid NOT NULL
);
CREATE INDEX media_blocklist_phash ON media_blocklist(phash);

CREATE TABLE media_jobs (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  kind text NOT NULL CHECK (kind IN ('process','remove','evidence-remove')),
  asset_id uuid REFERENCES media_assets(id),
  payload jsonb NOT NULL DEFAULT '{}',
  available_at timestamptz NOT NULL DEFAULT now(),
  attempts integer NOT NULL DEFAULT 0
);
CREATE INDEX media_jobs_pending ON media_jobs(available_at,id);

CREATE TABLE media_closed_cases (
  case_id uuid PRIMARY KEY
);
CREATE TABLE media_evidence (
  case_id uuid NOT NULL,
  asset_id uuid NOT NULL REFERENCES media_assets(id),
  object_key text NOT NULL,
  variants jsonb NOT NULL,
  PRIMARY KEY (case_id, asset_id)
);

CREATE TABLE erased_media_owners (owner_account_id uuid PRIMARY KEY);
CREATE TABLE media_erasures (owner uuid PRIMARY KEY);
CREATE TABLE media_erasure_assets (
  owner uuid NOT NULL REFERENCES erased_media_owners(owner_account_id),
  asset_id uuid NOT NULL REFERENCES media_assets(id),
  PRIMARY KEY (owner, asset_id)
);
CREATE TABLE outbox (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  event_id uuid NOT NULL UNIQUE,
  subject text NOT NULL,
  envelope jsonb NOT NULL,
  trace jsonb NOT NULL,
  published_at timestamptz,
  retry_after timestamptz
);
CREATE INDEX outbox_pending ON outbox (id) WHERE published_at IS NULL;
CREATE TABLE inbox (
  consumer text NOT NULL,
  event_id uuid NOT NULL,
  processed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (consumer, event_id)
);
