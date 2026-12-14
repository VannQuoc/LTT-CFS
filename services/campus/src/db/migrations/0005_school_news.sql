CREATE TABLE school_news (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  school_id uuid NOT NULL,
  account_id uuid,
  source text NOT NULL,
  title text NOT NULL,
  summary text NOT NULL,
  url text,
  url_hash text,
  content_hash text,
  published_at timestamptz NOT NULL,
  status text NOT NULL CHECK (status IN ('pending','published','rejected'))
);
CREATE UNIQUE INDEX school_news_url ON school_news (school_id,url_hash) WHERE url_hash IS NOT NULL;
CREATE UNIQUE INDEX school_news_content ON school_news (school_id,content_hash) WHERE content_hash IS NOT NULL;
CREATE INDEX school_news_queue ON school_news (school_id,status,id DESC);
CREATE TABLE school_news_crawls (
  school_id uuid NOT NULL,
  source text NOT NULL,
  source_url text NOT NULL,
  state text NOT NULL DEFAULT 'pending' CHECK (state IN ('pending','ok','blocked','error')),
  etag text,
  modified text,
  original_attempt timestamptz,
  last_success timestamptz,
  next_attempt timestamptz NOT NULL DEFAULT statement_timestamp(),
  PRIMARY KEY (school_id,source)
);
CREATE TABLE school_news_origins (
  origin text PRIMARY KEY,
  next_attempt timestamptz NOT NULL
);
