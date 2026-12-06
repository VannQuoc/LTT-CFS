CREATE TABLE erasure_completions (
  user_id uuid NOT NULL REFERENCES users(id),
  service text NOT NULL CHECK (service IN ('content', 'community')),
  completed_at timestamptz NOT NULL,
  PRIMARY KEY (user_id, service)
);

ALTER TABLE erasure_log ADD COLUMN last_emitted_at timestamptz;
UPDATE erasure_log SET last_emitted_at = erased_at WHERE erased_at IS NOT NULL;
-- Bản cũ có thể đã đối soát mục xoá JSONL mà không có yêu cầu gốc.
INSERT INTO erasure_log (user_id, requested_at, due_at, erased_at, last_emitted_at)
SELECT users.id, now(), now(), now(), now() FROM users
WHERE users.status = 'erased' AND NOT EXISTS (
  SELECT 1 FROM erasure_log WHERE user_id = users.id AND erased_at IS NOT NULL
);
CREATE INDEX erasure_log_completion_retry_idx
  ON erasure_log (last_emitted_at, id) WHERE erased_at IS NOT NULL;
