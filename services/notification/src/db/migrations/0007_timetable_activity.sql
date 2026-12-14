ALTER TABLE activity_notifications DROP CONSTRAINT activity_notifications_type_check;
ALTER TABLE activity_notifications ADD CHECK (type IN (
  'comment', 'reply', 'reaction', 'mention', 'post_removed', 'follow',
  'friend_request', 'friend_accept', 'join_approved', 'join_rejected', 'appeal_decision',
  'place_approved', 'place_rejected', 'timetable_changed'
));
