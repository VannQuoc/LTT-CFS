CREATE TABLE posts (
  id uuid PRIMARY KEY DEFAULT uuidv7() CHECK (uuid_extract_version(id) IS NOT DISTINCT FROM 7),
  author_id uuid NOT NULL,
  author_display_name text,
  body text NOT NULL CHECK (length(body) > 0),
  anonymous boolean NOT NULL,
  status text NOT NULL DEFAULT 'visible' CHECK (status IN ('visible', 'hidden')),
  created_at timestamptz NOT NULL DEFAULT date_trunc('milliseconds', clock_timestamp()),
  hidden_at timestamptz,
  hidden_by uuid,
  CHECK (anonymous = (author_display_name IS NULL)),
  CHECK ((status = 'hidden' AND hidden_at IS NOT NULL AND hidden_by IS NOT NULL)
      OR (status = 'visible' AND hidden_at IS NULL AND hidden_by IS NULL))
);

CREATE INDEX posts_status_page_idx ON posts (status, created_at DESC, id DESC);
CREATE INDEX posts_page_idx ON posts (created_at DESC, id DESC);
