ALTER TABLE posts DROP CONSTRAINT posts_audience_scope;
ALTER TABLE posts ADD CONSTRAINT posts_audience_scope CHECK (
  (scope_type IS NULL AND space_id IS NULL
    AND (audience_key = 'public' OR audience_key ~ '^followers:[0-9a-f-]{36}$'
      OR (audience_key IN ('story:everyone', 'story:close_friends') AND NOT anonymous AND expires_at IS NOT NULL)))
  OR (scope_type IS NOT DISTINCT FROM 'school' AND school_id IS NOT NULL
    AND scope_id = school_id AND audience_key = 'school:' || scope_id)
  OR (scope_type IS NOT DISTINCT FROM 'group' AND school_id IS NOT NULL
    AND audience_key IN ('group:' || scope_id || ':public', 'group:' || scope_id || ':members'))
);
CREATE TABLE story_viewers (
  post_id uuid NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  viewer_id uuid NOT NULL,
  viewed_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  PRIMARY KEY (post_id, viewer_id)
);
CREATE INDEX story_views_by_viewer ON story_viewers (viewer_id);
CREATE TABLE story_close_friends (
  owner_user_id uuid NOT NULL,
  viewer_user_id uuid NOT NULL,
  CHECK (owner_user_id <> viewer_user_id),
  PRIMARY KEY (owner_user_id, viewer_user_id)
);
CREATE INDEX story_close_friends_by_viewer ON story_close_friends (viewer_user_id);
CREATE INDEX stories_by_author ON posts (author_id, expires_at) WHERE audience_key LIKE 'story:%';
