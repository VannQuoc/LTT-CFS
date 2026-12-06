CREATE TABLE push_subscriptions (
  endpoint text PRIMARY KEY,
  user_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX push_subscriptions_user ON push_subscriptions (user_id);
CREATE TABLE push_dispatch (
  user_id uuid NOT NULL,
  sent_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX push_dispatch_user ON push_dispatch (user_id, sent_at);
CREATE INDEX push_dispatch_age ON push_dispatch (sent_at);
ALTER TABLE notifications ADD COLUMN push_pending boolean NOT NULL DEFAULT false;
CREATE INDEX notifications_push_pending ON notifications (updated_at, id) WHERE push_pending;
