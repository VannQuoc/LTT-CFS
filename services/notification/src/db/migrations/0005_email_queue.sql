CREATE TABLE notification_email_queue (
  id uuid PRIMARY KEY,
  recipient uuid NOT NULL,
  type text NOT NULL,
  post_id uuid,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  available_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX notification_email_pending ON notification_email_queue (available_at, id);
CREATE INDEX notification_email_recipient ON notification_email_queue (recipient);
CREATE INDEX notification_email_post ON notification_email_queue (post_id) WHERE post_id IS NOT NULL;
