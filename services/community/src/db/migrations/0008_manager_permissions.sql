CREATE SEQUENCE account_permission_revisions;

CREATE FUNCTION enqueue_account_permission_change(account uuid, actor uuid)
RETURNS void LANGUAGE sql SET search_path = public
AS $$
  SELECT enqueue_community_change(
    'community.manager.changed.v1', account,
    nextval('account_permission_revisions'),
    jsonb_build_object('accountId', account, 'userId', actor)
  );
$$;

CREATE FUNCTION account_manager_permission_changes() RETURNS trigger
LANGUAGE plpgsql SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    PERFORM enqueue_account_permission_change(OLD.account_id, OLD.user_id);
  ELSE
    IF TG_OP = 'UPDATE' THEN
      IF (NEW.account_id, NEW.user_id) IS DISTINCT FROM (OLD.account_id, OLD.user_id) THEN
        PERFORM enqueue_account_permission_change(OLD.account_id, OLD.user_id);
      ELSIF NEW.role = OLD.role THEN
        RETURN NULL;
      END IF;
    END IF;
    PERFORM enqueue_account_permission_change(NEW.account_id, NEW.user_id);
  END IF;
  RETURN NULL;
END;
$$;

CREATE TRIGGER account_managers_permission_changes
AFTER INSERT OR UPDATE OR DELETE ON account_managers
FOR EACH ROW EXECUTE FUNCTION account_manager_permission_changes();

CREATE FUNCTION account_status_permission_changes() RETURNS trigger
LANGUAGE plpgsql SET search_path = public
AS $$
BEGIN
  PERFORM enqueue_account_permission_change(NEW.id, m.user_id)
  FROM account_managers m WHERE m.account_id = NEW.id;
  RETURN NULL;
END;
$$;

CREATE TRIGGER accounts_status_permission_changes
AFTER UPDATE OF status, type ON accounts
FOR EACH ROW WHEN ((NEW.status, NEW.type) IS DISTINCT FROM (OLD.status, OLD.type))
EXECUTE FUNCTION account_status_permission_changes();
