CREATE TABLE timetable_contributions (
  id uuid PRIMARY KEY,
  school_id uuid NOT NULL,
  class_id uuid NOT NULL,
  user_id uuid,
  effective_from date NOT NULL,
  lessons jsonb NOT NULL,
  has_original boolean NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  created_at timestamptz NOT NULL DEFAULT statement_timestamp()
);
CREATE INDEX timetable_pending ON timetable_contributions (school_id, id) WHERE status = 'pending';
CREATE INDEX timetable_owner ON timetable_contributions (user_id);
CREATE TABLE timetable_versions (
  id uuid PRIMARY KEY REFERENCES timetable_contributions(id),
  school_id uuid NOT NULL,
  class_id uuid NOT NULL,
  effective_from date NOT NULL,
  superseded boolean NOT NULL DEFAULT false
);
CREATE UNIQUE INDEX timetable_effective_date ON timetable_versions (school_id,class_id,effective_from)
  WHERE NOT superseded;
