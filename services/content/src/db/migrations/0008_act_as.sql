ALTER TABLE posts
  ADD COLUMN author_account_id uuid,
  ADD COLUMN actor_user_id uuid,
  ADD CONSTRAINT posts_page_authorship_check CHECK (
    (author_account_id IS NULL AND actor_user_id IS NULL)
    OR (NOT anonymous AND author_account_id IS NOT NULL AND author_account_id = author_id)
  );

CREATE INDEX posts_actor_user_idx ON posts (actor_user_id) WHERE actor_user_id IS NOT NULL;
