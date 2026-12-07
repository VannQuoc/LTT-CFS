ALTER TABLE reactions ADD COLUMN notification_id uuid;
CREATE UNIQUE INDEX reactions_notification_id ON reactions (notification_id)
WHERE notification_id IS NOT NULL;
