ALTER TABLE cases ADD COLUMN decided_by uuid, ADD COLUMN archived_at timestamptz;

CREATE TABLE actions (
  id uuid PRIMARY KEY,
  case_id uuid NOT NULL REFERENCES cases(id),
  actor_id uuid,
  kind text NOT NULL,
  rule text,
  reason text,
  duration_minutes integer,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX actions_case ON actions(case_id, created_at, id);

CREATE TABLE appeals (
  case_id uuid PRIMARY KEY REFERENCES cases(id),
  id uuid NOT NULL UNIQUE DEFAULT uuidv7(),
  user_id uuid,
  body text,
  created_at timestamptz NOT NULL DEFAULT now(),
  reviewer_id uuid,
  result text CHECK (result IN ('uphold', 'reduce', 'overturn')),
  decided_at timestamptz
);

CREATE TABLE audit_log (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  case_id uuid NOT NULL REFERENCES cases(id),
  actor_id uuid NOT NULL,
  kind text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_log_retention ON audit_log(created_at);

CREATE FUNCTION reject_moderation_audit_changes() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Nhật ký kiểm duyệt chỉ được ghi thêm';
END;
$$;
CREATE TRIGGER audit_log_no_update BEFORE UPDATE OR TRUNCATE ON audit_log
FOR EACH STATEMENT EXECUTE FUNCTION reject_moderation_audit_changes();
