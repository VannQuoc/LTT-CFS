CREATE TABLE messaging_pts (
  user_id uuid PRIMARY KEY,
  pts bigint NOT NULL
);
CREATE TABLE messaging_user_events (
  user_id uuid NOT NULL,
  pts bigint NOT NULL,
  event_id uuid NOT NULL,
  conversation_id uuid NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  frame jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY(user_id, pts)
);
CREATE INDEX messaging_events_bus ON messaging_user_events(event_id);
CREATE INDEX messaging_events_retention ON messaging_user_events(created_at);
