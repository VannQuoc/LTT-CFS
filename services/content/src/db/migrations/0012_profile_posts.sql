CREATE INDEX posts_named_personal_profile_idx ON posts (author_id, created_at DESC, id DESC)
  WHERE NOT anonymous AND author_account_id IS NULL AND status = 'visible';
CREATE INDEX posts_named_page_profile_idx ON posts (author_account_id, created_at DESC, id DESC)
  WHERE NOT anonymous AND author_account_id IS NOT NULL AND status = 'visible';
