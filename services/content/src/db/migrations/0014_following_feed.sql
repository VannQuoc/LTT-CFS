CREATE INDEX posts_following_account ON posts(author_account_id, created_at DESC, id DESC)
  WHERE NOT anonymous AND status = 'visible';
CREATE INDEX posts_following_legacy ON posts(author_id, created_at DESC, id DESC)
  WHERE NOT anonymous AND author_account_id IS NULL AND status = 'visible';
