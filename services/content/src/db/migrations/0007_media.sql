CREATE TABLE post_attachments (
  post_id uuid NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  position integer NOT NULL,
  kind text NOT NULL DEFAULT 'media',
  media_id uuid NOT NULL UNIQUE,
  data jsonb NOT NULL DEFAULT '{}',
  PRIMARY KEY (post_id, position)
);

ALTER TABLE posts ADD COLUMN media_revision integer NOT NULL DEFAULT 1;
