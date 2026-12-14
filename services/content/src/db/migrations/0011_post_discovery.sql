CREATE EXTENSION IF NOT EXISTS unaccent WITH SCHEMA public;
CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA public;

-- Cố định từ điển mặc định để biểu thức lập chỉ mục nhất quán.
CREATE FUNCTION public.search_fold(value text)
RETURNS text LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
RETURN lower(public.unaccent('public.unaccent'::regdictionary, normalize(value)));

CREATE TABLE post_hashtags (
  post_id uuid NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  tag_key text NOT NULL,
  display text NOT NULL,
  ordinal integer NOT NULL,
  created_at timestamptz NOT NULL,
  PRIMARY KEY (post_id, tag_key)
);
CREATE INDEX post_hashtags_feed_idx ON post_hashtags (tag_key, created_at DESC, post_id DESC);

CREATE TABLE saved_posts (
  user_id uuid NOT NULL,
  post_id uuid NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  saved_at timestamptz NOT NULL DEFAULT date_trunc('milliseconds', clock_timestamp()),
  PRIMARY KEY (user_id, post_id)
);
CREATE INDEX saved_posts_page_idx ON saved_posts (user_id, saved_at DESC, post_id DESC);
CREATE INDEX saved_posts_post_idx ON saved_posts (post_id);
CREATE INDEX posts_school_recent_idx ON posts (school_id, created_at DESC)
  WHERE status = 'visible';

CREATE INDEX posts_search_text_idx ON posts USING gin (to_tsvector('simple', public.search_fold(body)));
CREATE INDEX posts_search_trgm_idx ON posts USING gin (public.search_fold(body) public.gin_trgm_ops);
