CREATE TABLE activity_notifications (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  recipient_id uuid NOT NULL,
  type text NOT NULL CHECK (type IN (
    'comment', 'reply', 'reaction', 'post_removed', 'follow', 'friend_request',
    'friend_accept', 'join_approved', 'join_rejected', 'appeal_decision'
  )),
  group_key uuid NOT NULL,
  post_id uuid,
  count integer NOT NULL CHECK (count > 0),
  outcome text CHECK (
    (type = 'appeal_decision' AND outcome IS NOT NULL AND outcome IN ('uphold', 'reduce', 'overturn'))
    OR (type <> 'appeal_decision' AND outcome IS NULL)
  ),
  window_started_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  read_at timestamptz
);
CREATE INDEX activity_retention ON activity_notifications (updated_at);
CREATE INDEX activity_page ON activity_notifications (recipient_id, id DESC);
CREATE INDEX activity_unread ON activity_notifications (recipient_id) WHERE read_at IS NULL;
CREATE INDEX activity_group ON activity_notifications (recipient_id, type, group_key, updated_at DESC);
CREATE INDEX activity_post ON activity_notifications (post_id) WHERE post_id IS NOT NULL;

CREATE TABLE deleted_notification_posts (post_id uuid PRIMARY KEY, deleted_at timestamptz NOT NULL);
CREATE INDEX deleted_notification_posts_retention ON deleted_notification_posts (deleted_at);

-- Bản cũ vẫn xoá thông báo hoạt động khi xử lý xoá tài khoản.
CREATE FUNCTION erase_activity_notifications() RETURNS trigger
LANGUAGE plpgsql SET search_path = public
AS $$
BEGIN
  DELETE FROM activity_notifications WHERE recipient_id = NEW.user_id;
  RETURN NEW;
END;
$$;
CREATE TRIGGER erase_activity_notifications
AFTER INSERT ON erased_recipients FOR EACH ROW EXECUTE FUNCTION erase_activity_notifications();
