CREATE TABLE data_exports (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id),
  status text NOT NULL CHECK (status IN ('pending', 'ready', 'cancelled')),
  expires_at timestamptz NOT NULL,
  completed text[] NOT NULL DEFAULT '{}',
  retry_at timestamptz,
  notified_at timestamptz
);
CREATE UNIQUE INDEX data_exports_active ON data_exports (user_id)
WHERE status IN ('pending', 'ready');
CREATE INDEX data_exports_due ON data_exports (expires_at);
CREATE TABLE data_export_limits (
  user_id uuid PRIMARY KEY REFERENCES users(id),
  next_request_at timestamptz NOT NULL
);
CREATE INDEX data_export_limits_due ON data_export_limits (next_request_at);

CREATE FUNCTION cancel_user_exports() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.status IN ('pending_erasure', 'erased') AND OLD.status IS DISTINCT FROM NEW.status THEN
    UPDATE data_exports SET status = 'cancelled', expires_at = now(), retry_at = NULL
    WHERE user_id = NEW.id;
    DELETE FROM data_export_limits WHERE user_id = NEW.id;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER cancel_user_exports AFTER UPDATE OF status ON users
FOR EACH ROW EXECUTE FUNCTION cancel_user_exports();
