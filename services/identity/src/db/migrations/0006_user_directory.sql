ALTER TABLE users
  ADD COLUMN display_name text NOT NULL DEFAULT 'Thành viên',
  ADD COLUMN created_at timestamptz NOT NULL DEFAULT now();
