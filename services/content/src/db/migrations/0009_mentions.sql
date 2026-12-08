CREATE TABLE content_mentions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id uuid REFERENCES posts(id) ON DELETE CASCADE,
  comment_id uuid REFERENCES comments(id) ON DELETE CASCADE,
  account_id uuid NOT NULL,
  user_id uuid NOT NULL,
  tokens text[] NOT NULL CHECK (cardinality(tokens) > 0),
  CHECK (num_nonnulls(post_id, comment_id) = 1),
  UNIQUE (post_id, account_id),
  UNIQUE (comment_id, account_id)
);
CREATE INDEX content_mentions_user ON content_mentions (user_id);

-- Chặn ghi muộn từ yêu cầu đã phân giải handle trước khi xoá tài khoản.
CREATE TABLE erased_mention_recipients (
  user_id uuid PRIMARY KEY
);
