CREATE TABLE outbox (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  event_id uuid NOT NULL UNIQUE,
  subject text NOT NULL,
  envelope jsonb NOT NULL,
  trace jsonb NOT NULL,
  published_at timestamptz,
  retry_after timestamptz
);
CREATE INDEX outbox_pending ON outbox (id) WHERE published_at IS NULL;

CREATE TABLE inbox (
  consumer text NOT NULL,
  event_id uuid NOT NULL,
  processed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (consumer, event_id)
);

CREATE TABLE erased_users (user_id uuid PRIMARY KEY);
CREATE TABLE teachers (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  school_id uuid NOT NULL,
  name text NOT NULL,
  subject text NOT NULL,
  external_key text,
  review_count integer NOT NULL DEFAULT 0,
  averages jsonb NOT NULL DEFAULT '{}',
  UNIQUE (school_id, external_key)
);
CREATE INDEX teachers_school ON teachers (school_id, name, id);
CREATE TABLE teacher_reviews (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  public_id uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  teacher_id uuid NOT NULL REFERENCES teachers (id),
  is_anonymous boolean NOT NULL,
  scores jsonb NOT NULL,
  body text NOT NULL,
  version integer NOT NULL DEFAULT 1,
  published_at timestamptz NOT NULL,
  visible boolean NOT NULL,
  hidden boolean NOT NULL DEFAULT false,
  UNIQUE (teacher_id, id)
);
CREATE INDEX teacher_reviews_teacher ON teacher_reviews (teacher_id, public_id);
CREATE INDEX teacher_reviews_due ON teacher_reviews (published_at, teacher_id) WHERE NOT visible;
CREATE TABLE teacher_review_versions (
  review_id uuid NOT NULL REFERENCES teacher_reviews (id) ON DELETE CASCADE,
  version integer NOT NULL,
  body text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (review_id, version)
);
CREATE TABLE teacher_review_authorship (
  teacher_id uuid NOT NULL,
  review_id uuid NOT NULL UNIQUE,
  user_id uuid NOT NULL,
  PRIMARY KEY (teacher_id, user_id),
  FOREIGN KEY (teacher_id, review_id) REFERENCES teacher_reviews (teacher_id, id) ON DELETE CASCADE
);
CREATE INDEX teacher_review_authorship_user ON teacher_review_authorship (user_id);
CREATE TABLE teacher_review_holds (
  case_id uuid PRIMARY KEY,
  public_id uuid NOT NULL,
  school_id uuid NOT NULL,
  version integer NOT NULL,
  body text NOT NULL,
  anonymous boolean NOT NULL,
  closed_at timestamptz
);
CREATE TABLE teacher_review_actions (
  operation_id uuid PRIMARY KEY,
  case_id uuid NOT NULL REFERENCES teacher_review_holds (case_id) ON DELETE CASCADE
);
CREATE TABLE map_categories (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  school_id uuid NOT NULL,
  name text NOT NULL,
  icon_key text NOT NULL,
  colour_token text NOT NULL,
  UNIQUE (school_id, id)
);
CREATE INDEX map_categories_school ON map_categories (school_id);
CREATE TABLE school_maps (
  school_id uuid PRIMARY KEY,
  viewport jsonb NOT NULL
);
CREATE TABLE map_labels (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  school_id uuid NOT NULL,
  label text NOT NULL,
  shape jsonb NOT NULL
);
CREATE INDEX map_labels_school ON map_labels (school_id);
CREATE TABLE saved_lists (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  school_id uuid NOT NULL,
  user_id uuid NOT NULL,
  name text NOT NULL
);
CREATE INDEX saved_lists_owner ON saved_lists (user_id, school_id, id);
CREATE TABLE saved_items (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  list_id uuid NOT NULL REFERENCES saved_lists (id) ON DELETE CASCADE,
  target_type text NOT NULL CHECK (target_type IN ('teacher', 'place', 'pin')),
  target_id uuid,
  label text,
  note text,
  coordinates jsonb,
  CHECK ((target_type = 'pin' AND target_id IS NULL AND label IS NOT NULL AND coordinates IS NOT NULL)
      OR (target_type <> 'pin' AND target_id IS NOT NULL AND label IS NULL AND coordinates IS NULL)),
  UNIQUE (list_id, target_type, target_id)
);
