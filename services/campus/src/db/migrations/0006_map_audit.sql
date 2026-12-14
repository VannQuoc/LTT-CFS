CREATE TABLE campus_map_audit (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  school_id uuid NOT NULL,
  actor_id uuid,
  target_id uuid NOT NULL,
  action text NOT NULL,
  previous_build_id uuid,
  build_id uuid,
  created_at timestamptz NOT NULL DEFAULT statement_timestamp()
);
CREATE INDEX campus_map_audit_school ON campus_map_audit(school_id,id DESC);
CREATE INDEX campus_map_activation_history ON campus_map_audit(school_id,id DESC)
  WHERE action IN ('basemap.activate','basemap.reset');
