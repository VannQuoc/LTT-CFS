ALTER TABLE groups
  ADD COLUMN discoverability text CHECK (discoverability IN ('hidden', 'discoverable')),
  ADD COLUMN join_policy text CHECK (join_policy IN ('open', 'request_approval', 'invite_only'));

CREATE INDEX groups_discoverable_school
  ON groups (school_id, name, id)
  WHERE discoverability = 'discoverable' AND status = 'active' AND type <> 'school';

CREATE TABLE erased_signup_users (user_id uuid PRIMARY KEY);
