CREATE TABLE basemap_uploads (
  id uuid PRIMARY KEY,
  school_id uuid NOT NULL,
  owner_id uuid,
  bytes bigint NOT NULL CHECK (bytes > 0),
  expires_at timestamptz NOT NULL,
  published_url text,
  cleanup_pending boolean NOT NULL DEFAULT true
);
CREATE INDEX basemap_expired ON basemap_uploads (expires_at) WHERE cleanup_pending;
