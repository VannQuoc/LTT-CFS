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

CREATE TABLE cases (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  target_type text NOT NULL CHECK (target_type IN ('post', 'comment')),
  target_id uuid NOT NULL,
  target_version integer NOT NULL CHECK (target_version > 0),
  tier text NOT NULL CHECK (tier IN ('group', 'school', 'platform')),
  group_id uuid,
  school_id uuid,
  priority smallint NOT NULL DEFAULT 0 CHECK (priority IN (0, 1, 2)),
  evidence_available boolean,
  reach integer NOT NULL DEFAULT 0 CHECK (reach >= 0),
  report_count integer NOT NULL DEFAULT 0 CHECK (report_count >= 0),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'open', 'closed')),
  outcome text CHECK (outcome IN ('no_violation', 'violation')),
  assignee_id uuid,
  claimed_until timestamptz,
  opened_at timestamptz,
  closed_at timestamptz,
  CHECK ((status = 'closed') = (outcome IS NOT NULL AND closed_at IS NOT NULL)),
  CHECK ((assignee_id IS NULL) = (claimed_until IS NULL)),
  CHECK (tier <> 'group' OR group_id IS NOT NULL),
  CHECK (tier <> 'school' OR school_id IS NOT NULL)
);

CREATE UNIQUE INDEX cases_active_target ON cases (target_type, target_id)
  WHERE status IN ('pending', 'open');
CREATE INDEX cases_school_queue ON cases (school_id, priority DESC, opened_at, id)
  WHERE status = 'open';
CREATE INDEX cases_group_queue ON cases (group_id, priority DESC, opened_at, id)
  WHERE status = 'open';
CREATE INDEX cases_closed ON cases (closed_at) WHERE status = 'closed';

CREATE TABLE reports (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  case_id uuid NOT NULL REFERENCES cases(id) ON DELETE CASCADE,
  reporter_id uuid,
  reason text NOT NULL,
  note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (case_id, reporter_id)
);
CREATE INDEX reports_reporter_window ON reports (reporter_id, created_at DESC)
  WHERE reporter_id IS NOT NULL;

CREATE TABLE erased_reporters (
  user_id uuid PRIMARY KEY
);
