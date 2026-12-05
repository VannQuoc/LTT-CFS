CREATE TABLE outbox (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  event_id uuid NOT NULL UNIQUE,
  subject text NOT NULL,
  envelope jsonb NOT NULL,
  trace jsonb NOT NULL,
  published_at timestamptz,
  retry_after timestamptz
);
CREATE INDEX outbox_pending ON outbox (id) WHERE published_at IS NULL;

CREATE TABLE group_permission_versions (
  group_id uuid PRIMARY KEY REFERENCES groups (id) ON DELETE CASCADE,
  version bigint NOT NULL
);

CREATE TABLE user_audience_versions (
  user_id uuid PRIMARY KEY,
  version bigint NOT NULL
);

-- Giữ phiên bản cuối trong cùng giao dịch khi khoá ngoại xoá bộ đếm của nhóm.
CREATE TABLE group_permission_deletions (
  group_id uuid PRIMARY KEY,
  version bigint NOT NULL
);

CREATE FUNCTION enqueue_community_change(event_subject text, entity uuid, revision bigint, payload jsonb)
RETURNS void LANGUAGE plpgsql SET search_path = public
AS $$
DECLARE
  event_uuid uuid := gen_random_uuid();
BEGIN
  INSERT INTO outbox (event_id, subject, envelope, trace)
  VALUES (event_uuid, event_subject,
          jsonb_build_object('event_id', event_uuid, 'entity_id', entity,
                             'version', revision, 'payload', payload),
          '{}'::jsonb);
  PERFORM pg_notify('outbox_ready', '');
END;
$$;

CREATE FUNCTION enqueue_permission_change(changed_group uuid, school uuid, users uuid[])
RETURNS void LANGUAGE plpgsql SET search_path = public
AS $$
DECLARE
  revision bigint;
  first_user integer;
BEGIN
  -- Khoá nhóm trước bộ đếm để việc xoá nhóm thấy phiên bản đã commit cuối cùng.
  PERFORM 1 FROM groups WHERE id = changed_group FOR KEY SHARE;
  IF NOT FOUND THEN
    RETURN;
  END IF;
  -- Mỗi lô có một phiên bản riêng. Mảng rỗng áp dụng cho toàn nhóm.
  FOR first_user IN 1 .. greatest(1, cardinality(users)) BY 500 LOOP
    INSERT INTO group_permission_versions (group_id, version)
    VALUES (changed_group, 1)
    ON CONFLICT (group_id) DO UPDATE SET version = group_permission_versions.version + 1
    RETURNING version INTO revision;

    PERFORM enqueue_community_change(
      'community.permissions.changed.v1', changed_group, revision,
      jsonb_build_object('groupId', changed_group, 'schoolId', school,
                         'userIds', to_jsonb(users[first_user : first_user + 499]))
    );
  END LOOP;
END;
$$;

CREATE FUNCTION enqueue_audience_change(changed_user uuid)
RETURNS void LANGUAGE plpgsql SET search_path = public
AS $$
DECLARE
  revision bigint;
BEGIN
  INSERT INTO user_audience_versions (user_id, version)
  VALUES (changed_user, 1)
  ON CONFLICT (user_id) DO UPDATE SET version = user_audience_versions.version + 1
  RETURNING version INTO revision;

  PERFORM enqueue_community_change(
    'community.audience.changed.v1', changed_user, revision,
    jsonb_build_object('userId', changed_user)
  );
END;
$$;

CREATE FUNCTION membership_changes() RETURNS trigger
LANGUAGE plpgsql SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    PERFORM enqueue_permission_change(g.id, g.school_id, array_agg(DISTINCT c.user_id ORDER BY c.user_id))
    FROM (
      SELECT coalesce(n.group_id, o.group_id) AS group_id,
             coalesce(n.user_id, o.user_id) AS user_id
      FROM changed_rows n FULL JOIN previous_rows o USING (group_id, user_id)
      WHERE (n.status, n.timeout_until) IS DISTINCT FROM (o.status, o.timeout_until)
    ) c JOIN groups g ON g.id = c.group_id
    GROUP BY g.id ORDER BY g.id;

    PERFORM enqueue_audience_change(c.user_id)
    FROM (
      SELECT coalesce(n.group_id, o.group_id) AS group_id,
             coalesce(n.user_id, o.user_id) AS user_id
      FROM changed_rows n FULL JOIN previous_rows o USING (group_id, user_id)
      WHERE n.status IS DISTINCT FROM o.status
    ) c JOIN groups g ON g.id = c.group_id
    GROUP BY c.user_id ORDER BY c.user_id;
  ELSE
    PERFORM enqueue_permission_change(g.id, g.school_id, array_agg(DISTINCT c.user_id ORDER BY c.user_id))
    FROM changed_rows c JOIN groups g ON g.id = c.group_id
    GROUP BY g.id ORDER BY g.id;

    PERFORM enqueue_audience_change(c.user_id)
    FROM changed_rows c JOIN groups g ON g.id = c.group_id
    GROUP BY c.user_id ORDER BY c.user_id;
  END IF;
  RETURN NULL;
END;
$$;

CREATE FUNCTION member_role_changes() RETURNS trigger
LANGUAGE plpgsql SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    PERFORM enqueue_permission_change(g.id, g.school_id, array_agg(DISTINCT c.user_id ORDER BY c.user_id))
    FROM (
      SELECT group_id, user_id, role_id
      FROM changed_rows n FULL JOIN previous_rows o USING (group_id, user_id, role_id)
      WHERE n.role_id IS NULL OR o.role_id IS NULL
    ) c JOIN groups g ON g.id = c.group_id
    GROUP BY g.id ORDER BY g.id;
  ELSE
    -- Vai trò hoặc tư cách thành viên bị xoá đã có sự kiện riêng.
    PERFORM enqueue_permission_change(g.id, g.school_id, array_agg(DISTINCT c.user_id ORDER BY c.user_id))
    FROM changed_rows c JOIN groups g ON g.id = c.group_id
    JOIN memberships m ON (m.group_id, m.user_id) = (c.group_id, c.user_id)
    JOIN roles r ON (r.group_id, r.id) = (c.group_id, c.role_id)
    GROUP BY g.id ORDER BY g.id;
  END IF;
  RETURN NULL;
END;
$$;

CREATE FUNCTION role_changes() RETURNS trigger
LANGUAGE plpgsql SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    PERFORM enqueue_permission_change(g.id, g.school_id, ARRAY[]::uuid[])
    FROM changed_rows n FULL JOIN previous_rows o USING (id, group_id)
    JOIN groups g ON g.id = group_id
    WHERE (n.permissions, n.position) IS DISTINCT FROM (o.permissions, o.position)
    GROUP BY g.id ORDER BY g.id;
  ELSE
    PERFORM enqueue_permission_change(g.id, g.school_id, ARRAY[]::uuid[])
    FROM changed_rows c JOIN groups g ON g.id = c.group_id
    GROUP BY g.id ORDER BY g.id;
  END IF;
  RETURN NULL;
END;
$$;

CREATE FUNCTION space_changes() RETURNS trigger
LANGUAGE plpgsql SET search_path = public
AS $$
BEGIN
  PERFORM enqueue_permission_change(g.id, g.school_id, ARRAY[]::uuid[])
  FROM changed_rows c JOIN groups g ON g.id = c.group_id
  GROUP BY g.id ORDER BY g.id;
  RETURN NULL;
END;
$$;

CREATE FUNCTION overwrite_changes() RETURNS trigger
LANGUAGE plpgsql SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    PERFORM enqueue_permission_change(g.id, g.school_id,
      CASE WHEN bool_or(c.target_type = 'role') THEN ARRAY[]::uuid[]
           ELSE array_agg(DISTINCT c.target_id ORDER BY c.target_id) END)
    FROM (
      SELECT space_id, target_type, target_id
      FROM changed_rows n FULL JOIN previous_rows o USING (space_id, target_type, target_id)
      WHERE (n.allow, n.deny) IS DISTINCT FROM (o.allow, o.deny)
    ) c JOIN spaces s ON s.id = c.space_id
    JOIN groups g ON g.id = s.group_id
    GROUP BY g.id ORDER BY g.id;
  ELSE
    PERFORM enqueue_permission_change(g.id, g.school_id,
      CASE WHEN bool_or(c.target_type = 'role') THEN ARRAY[]::uuid[]
           ELSE array_agg(DISTINCT c.target_id ORDER BY c.target_id) END)
    FROM changed_rows c JOIN spaces s ON s.id = c.space_id
    JOIN groups g ON g.id = s.group_id
    WHERE TG_OP = 'INSERT'
       OR (c.target_type = 'role' AND EXISTS (
         SELECT 1 FROM roles r WHERE r.id = c.target_id AND r.group_id = g.id
       ))
       OR (c.target_type = 'member' AND EXISTS (
         SELECT 1 FROM memberships m WHERE m.group_id = g.id AND m.user_id = c.target_id
       ))
    GROUP BY g.id ORDER BY g.id;
  END IF;
  RETURN NULL;
END;
$$;

CREATE FUNCTION remember_deleted_group_version() RETURNS trigger
LANGUAGE plpgsql SET search_path = public
AS $$
BEGIN
  INSERT INTO group_permission_deletions (group_id, version)
  VALUES (OLD.id, 1 + coalesce(
    (SELECT version FROM group_permission_versions WHERE group_id = OLD.id), 0));
  RETURN OLD;
END;
$$;

CREATE TRIGGER groups_remember_deleted_version
BEFORE DELETE ON groups FOR EACH ROW EXECUTE FUNCTION remember_deleted_group_version();

CREATE FUNCTION group_changes() RETURNS trigger
LANGUAGE plpgsql SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    PERFORM enqueue_community_change(
      'community.permissions.changed.v1', c.id, d.version,
      jsonb_build_object('groupId', c.id, 'schoolId', c.school_id, 'userIds', '[]'::jsonb)
    )
    FROM changed_rows c JOIN group_permission_deletions d ON d.group_id = c.id
    ORDER BY c.id;

    DELETE FROM group_permission_deletions d USING changed_rows c WHERE d.group_id = c.id;
  ELSE
    PERFORM enqueue_permission_change(n.id, n.school_id, ARRAY[]::uuid[])
    FROM changed_rows n JOIN previous_rows o USING (id)
    WHERE (n.owner_user_id, n.status, n.parent_id)
          IS DISTINCT FROM (o.owner_user_id, o.status, o.parent_id)
    ORDER BY n.id;
  END IF;
  RETURN NULL;
END;
$$;

CREATE FUNCTION follow_changes() RETURNS trigger
LANGUAGE plpgsql SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    PERFORM enqueue_audience_change(n.follower_user_id)
    FROM changed_rows n LEFT JOIN previous_rows o USING (follower_user_id, account_id)
    WHERE n.status = 'active' AND o.status IS DISTINCT FROM 'active'
    GROUP BY n.follower_user_id ORDER BY n.follower_user_id;
  ELSE
    PERFORM enqueue_audience_change(c.follower_user_id)
    FROM changed_rows c WHERE c.status = 'active'
    GROUP BY c.follower_user_id ORDER BY c.follower_user_id;
  END IF;
  RETURN NULL;
END;
$$;

CREATE FUNCTION block_changes() RETURNS trigger
LANGUAGE plpgsql SET search_path = public
AS $$
BEGIN
  PERFORM enqueue_audience_change(c.user_id)
  FROM (
    SELECT blocker_user_id AS user_id FROM changed_rows
    UNION
    SELECT blocked_user_id FROM changed_rows
  ) c ORDER BY c.user_id;
  RETURN NULL;
END;
$$;

CREATE TRIGGER memberships_change_insert
AFTER INSERT ON memberships
REFERENCING NEW TABLE AS changed_rows
FOR EACH STATEMENT EXECUTE FUNCTION membership_changes();

CREATE TRIGGER memberships_change_update
AFTER UPDATE ON memberships
REFERENCING OLD TABLE AS previous_rows NEW TABLE AS changed_rows
FOR EACH STATEMENT EXECUTE FUNCTION membership_changes();

CREATE TRIGGER memberships_change_delete
AFTER DELETE ON memberships
REFERENCING OLD TABLE AS changed_rows
FOR EACH STATEMENT EXECUTE FUNCTION membership_changes();

CREATE TRIGGER member_roles_change_insert
AFTER INSERT ON member_roles
REFERENCING NEW TABLE AS changed_rows
FOR EACH STATEMENT EXECUTE FUNCTION member_role_changes();

CREATE TRIGGER member_roles_change_update
AFTER UPDATE ON member_roles
REFERENCING OLD TABLE AS previous_rows NEW TABLE AS changed_rows
FOR EACH STATEMENT EXECUTE FUNCTION member_role_changes();

CREATE TRIGGER member_roles_change_delete
AFTER DELETE ON member_roles
REFERENCING OLD TABLE AS changed_rows
FOR EACH STATEMENT EXECUTE FUNCTION member_role_changes();

CREATE TRIGGER roles_change_insert
AFTER INSERT ON roles
REFERENCING NEW TABLE AS changed_rows
FOR EACH STATEMENT EXECUTE FUNCTION role_changes();

CREATE TRIGGER roles_change_update
AFTER UPDATE ON roles
REFERENCING OLD TABLE AS previous_rows NEW TABLE AS changed_rows
FOR EACH STATEMENT EXECUTE FUNCTION role_changes();

CREATE TRIGGER roles_change_delete
AFTER DELETE ON roles
REFERENCING OLD TABLE AS changed_rows
FOR EACH STATEMENT EXECUTE FUNCTION role_changes();

CREATE TRIGGER spaces_change_insert
AFTER INSERT ON spaces
REFERENCING NEW TABLE AS changed_rows
FOR EACH STATEMENT EXECUTE FUNCTION space_changes();

CREATE TRIGGER spaces_change_delete
AFTER DELETE ON spaces
REFERENCING OLD TABLE AS changed_rows
FOR EACH STATEMENT EXECUTE FUNCTION space_changes();

CREATE TRIGGER space_overwrites_change_insert
AFTER INSERT ON space_overwrites
REFERENCING NEW TABLE AS changed_rows
FOR EACH STATEMENT EXECUTE FUNCTION overwrite_changes();

CREATE TRIGGER space_overwrites_change_update
AFTER UPDATE ON space_overwrites
REFERENCING OLD TABLE AS previous_rows NEW TABLE AS changed_rows
FOR EACH STATEMENT EXECUTE FUNCTION overwrite_changes();

CREATE TRIGGER space_overwrites_change_delete
AFTER DELETE ON space_overwrites
REFERENCING OLD TABLE AS changed_rows
FOR EACH STATEMENT EXECUTE FUNCTION overwrite_changes();

CREATE TRIGGER groups_change_update
AFTER UPDATE ON groups
REFERENCING OLD TABLE AS previous_rows NEW TABLE AS changed_rows
FOR EACH STATEMENT EXECUTE FUNCTION group_changes();

CREATE TRIGGER groups_change_delete
AFTER DELETE ON groups
REFERENCING OLD TABLE AS changed_rows
FOR EACH STATEMENT EXECUTE FUNCTION group_changes();

CREATE TRIGGER follows_change_insert
AFTER INSERT ON follows
REFERENCING NEW TABLE AS changed_rows
FOR EACH STATEMENT EXECUTE FUNCTION follow_changes();

CREATE TRIGGER follows_change_update
AFTER UPDATE ON follows
REFERENCING OLD TABLE AS previous_rows NEW TABLE AS changed_rows
FOR EACH STATEMENT EXECUTE FUNCTION follow_changes();

CREATE TRIGGER follows_change_delete
AFTER DELETE ON follows
REFERENCING OLD TABLE AS changed_rows
FOR EACH STATEMENT EXECUTE FUNCTION follow_changes();

CREATE TRIGGER blocks_change_insert
AFTER INSERT ON blocks
REFERENCING NEW TABLE AS changed_rows
FOR EACH STATEMENT EXECUTE FUNCTION block_changes();

CREATE TRIGGER blocks_change_delete
AFTER DELETE ON blocks
REFERENCING OLD TABLE AS changed_rows
FOR EACH STATEMENT EXECUTE FUNCTION block_changes();
