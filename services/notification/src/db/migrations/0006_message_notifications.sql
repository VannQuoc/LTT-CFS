ALTER TABLE notifications DROP CONSTRAINT notifications_type_check;
ALTER TABLE notifications ALTER COLUMN outcome DROP NOT NULL;
ALTER TABLE notifications ADD CHECK (
  (type = 'case_outcome' AND outcome IS NOT NULL) OR (type = 'message' AND outcome IS NULL)
);
