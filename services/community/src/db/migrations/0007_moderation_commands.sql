CREATE TABLE moderation_commands (
  id uuid PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now()
);
