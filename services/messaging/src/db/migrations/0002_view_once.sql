ALTER TABLE messages
  ADD COLUMN view_once_expires_at timestamptz,
  ADD COLUMN view_once_opened_at timestamptz,
  ADD COLUMN view_once_session_id uuid,
  ADD COLUMN view_once_delete_at timestamptz,
  ADD COLUMN view_once_hidden boolean NOT NULL DEFAULT false,
  ADD CHECK (view_once_expires_at IS NULL OR kind = 'image'),
  ADD CHECK ((view_once_opened_at IS NULL) = (view_once_session_id IS NULL));
CREATE INDEX messages_view_once_purge ON messages (view_once_delete_at) WHERE view_once_expires_at IS NOT NULL;
CREATE TABLE message_evidence_holds (
  case_id uuid PRIMARY KEY,
  message_id uuid NOT NULL REFERENCES messages(id) ON DELETE CASCADE
);
CREATE INDEX message_evidence_by_message ON message_evidence_holds(message_id);
