CREATE TABLE campus_basemap_versions (
  id uuid PRIMARY KEY,
  school_id uuid NOT NULL,
  basemap jsonb NOT NULL,
  active boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT statement_timestamp()
);
CREATE UNIQUE INDEX campus_active_basemap ON campus_basemap_versions(school_id) WHERE active;
CREATE INDEX campus_basemap_history ON campus_basemap_versions(school_id,created_at DESC,id DESC);
CREATE TABLE campus_map_audit (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  school_id uuid NOT NULL,
  actor_id uuid,
  target_id uuid NOT NULL,
  action text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT statement_timestamp()
);
CREATE INDEX campus_map_audit_school ON campus_map_audit(school_id,id DESC);
