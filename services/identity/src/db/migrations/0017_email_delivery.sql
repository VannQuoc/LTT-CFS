CREATE TABLE email_suppressions (
  email_hash text PRIMARY KEY CHECK (email_hash ~ '^[0-9a-f]{64}$'),
  reason text NOT NULL CHECK (reason IN ('bounce', 'complaint')),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

CREATE TABLE email_webhook_receipts (
  event_id text PRIMARY KEY,
  expires_at timestamptz NOT NULL
);
CREATE INDEX email_webhook_expiry ON email_webhook_receipts (expires_at);

CREATE TABLE email_log (
  reservation_id uuid PRIMARY KEY,
  recipient_id uuid REFERENCES users(id) ON DELETE CASCADE,
  email_hash text,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  unsubscribe_expires bigint,
  notification_type text,
  delivered boolean NOT NULL DEFAULT false
);
CREATE INDEX email_log_created ON email_log (created_at);
CREATE INDEX email_log_recipient ON email_log (recipient_id, created_at);

CREATE FUNCTION forget_email_deliveries() RETURNS trigger
LANGUAGE plpgsql SET search_path = public
AS $$
BEGIN
  UPDATE email_log SET recipient_id = NULL, email_hash = NULL,
    unsubscribe_expires = NULL, notification_type = NULL
  WHERE recipient_id = NEW.id;
  RETURN NEW;
END;
$$;

CREATE TRIGGER forget_email_deliveries_on_erasure
  AFTER UPDATE OF status ON users
  FOR EACH ROW WHEN (NEW.status = 'erased' AND OLD.status IS DISTINCT FROM NEW.status)
  EXECUTE FUNCTION forget_email_deliveries();
