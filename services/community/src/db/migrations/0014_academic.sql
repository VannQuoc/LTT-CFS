CREATE TABLE student_profiles (
  user_id uuid PRIMARY KEY,
  selection jsonb NOT NULL,
  school_id uuid REFERENCES groups(id),
  grade smallint CHECK (grade IN (10, 11, 12)),
  cohort text,
  class_id uuid REFERENCES groups(id) ON DELETE SET NULL
);
CREATE INDEX student_profiles_school ON student_profiles(school_id);
CREATE INDEX class_lookup ON groups(school_id, name, id) WHERE type = 'class' AND status = 'active';
