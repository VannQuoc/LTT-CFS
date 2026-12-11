-- Không suy đoán trường hoặc người xem cho các bài đã xuất bản.
ALTER TABLE posts
  ADD COLUMN audience_key text NOT NULL DEFAULT 'public',
  ADD COLUMN space_id uuid,
  ADD COLUMN school_id uuid,
  ADD COLUMN confession_number integer,
  ADD CONSTRAINT posts_confession_number CHECK (
    confession_number IS NULL OR (anonymous AND school_id IS NOT NULL AND confession_number > 0)
  ),
  ADD CONSTRAINT posts_audience_scope CHECK (
    (scope_type IS NULL AND space_id IS NULL
      AND (audience_key = 'public' OR audience_key ~ '^followers:[0-9a-f-]{36}$'))
    OR (scope_type IS NOT DISTINCT FROM 'school' AND school_id IS NOT NULL
      AND scope_id = school_id AND audience_key = 'school:' || scope_id)
    OR (scope_type IS NOT DISTINCT FROM 'group' AND school_id IS NOT NULL
      AND audience_key IN ('group:' || scope_id || ':public', 'group:' || scope_id || ':members'))
  );

CREATE INDEX posts_audience_recent_idx ON posts (audience_key, created_at DESC, id DESC);
CREATE UNIQUE INDEX posts_confession_number_key ON posts (school_id, confession_number)
  WHERE confession_number IS NOT NULL;
CREATE TABLE confession_counters (
  school_id uuid PRIMARY KEY,
  last_number integer NOT NULL CHECK (last_number > 0)
);

CREATE TABLE viewer_audiences (
  user_id uuid PRIMARY KEY,
  revision bigint NOT NULL,
  keys text[] NOT NULL,
  blocked_user_ids uuid[] NOT NULL
);
