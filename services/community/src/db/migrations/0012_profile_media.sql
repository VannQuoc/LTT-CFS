CREATE TABLE account_profile_media (
  account_id uuid PRIMARY KEY REFERENCES accounts (id) ON DELETE CASCADE,
  avatar_media_id uuid,
  banner_media_id uuid
);
