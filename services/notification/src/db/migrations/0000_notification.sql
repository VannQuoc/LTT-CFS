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
CREATE TABLE notifications (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  recipient_id uuid NOT NULL,
  type text NOT NULL CHECK (type = 'case_outcome'),
  group_key uuid NOT NULL,
  count integer NOT NULL CHECK (count > 0),
  outcome text NOT NULL CHECK (outcome IN ('no_violation', 'violation')),
  window_started_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  read_at timestamptz
);
CREATE INDEX notifications_retention ON notifications (updated_at);
CREATE INDEX notifications_page ON notifications (recipient_id, id DESC);
CREATE INDEX notifications_unread ON notifications (recipient_id) WHERE read_at IS NULL;
CREATE INDEX notifications_group ON notifications (recipient_id, type, group_key, updated_at DESC);
CREATE TABLE erased_recipients (user_id uuid PRIMARY KEY);
