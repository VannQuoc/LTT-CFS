\set ON_ERROR_STOP on
SET log_statement TO 'none';
SET log_min_duration_statement TO -1;
SET log_min_duration_sample TO -1;
SET log_min_error_statement TO 'panic';
SET password_encryption TO 'scram-sha-256';

SELECT format('CREATE ROLE %I LOGIN', role_name)
FROM (VALUES (:'app_role'), (:'migration_role')) AS roles(role_name)
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = role_name)
\gexec

ALTER ROLE :"app_role" PASSWORD :'app_password'
  NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
ALTER ROLE :"migration_role" PASSWORD :'migration_password'
  NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
ALTER ROLE :"app_role" SET statement_timeout = '5s';

SELECT format('CREATE DATABASE %I OWNER postgres', :'db_name')
WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = :'db_name')
\gexec
REVOKE ALL ON DATABASE :"db_name" FROM PUBLIC;
GRANT CONNECT ON DATABASE :"db_name" TO :"app_role", :"migration_role";
\connect :db_name
REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO :"app_role";
GRANT USAGE, CREATE ON SCHEMA public TO :"migration_role";
-- Required for the migrator's private history schema.
GRANT CREATE ON DATABASE :"db_name" TO :"migration_role";
