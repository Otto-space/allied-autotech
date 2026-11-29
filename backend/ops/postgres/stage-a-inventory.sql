-- Stage A: manual, read-only inventory in the existing pgAdmin connection.
-- Corrected development target: allied_autotech_dev. No database rename needed.
-- No passwords, connection strings, application rows or foreign-server options.
-- Run the whole script. If any statement fails, stop and execute ROLLBACK.
-- This script has not been executed by the agent against PostgreSQL.

BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY;

SET LOCAL search_path = pg_catalog;
SET LOCAL statement_timeout = '20s';
SET LOCAL lock_timeout = '2s';

DO $stage_a$
BEGIN
  IF current_database() <> 'allied_autotech_dev'
     OR inet_server_addr() IS DISTINCT FROM '127.0.0.1'::inet
     OR inet_server_port() IS DISTINCT FROM 5432
     OR current_setting('server_version_num')::integer <> 170006
     OR session_user <> 'postgres'
     OR current_user <> 'postgres'
  THEN
    RAISE EXCEPTION 'Stage A target or identity mismatch';
  END IF;
END
$stage_a$;

SELECT current_database() AS database,
       session_user, current_user,
       inet_server_addr() AS host,
       inet_server_port() AS port,
       current_setting('server_version') AS version,
       current_setting('transaction_read_only') AS read_only;

SELECT datname, pg_get_userbyid(datdba) AS owner, datacl
FROM pg_database
WHERE datname = current_database();

SELECT nspname AS schema,
       pg_get_userbyid(nspowner) AS owner,
       nspacl
FROM pg_namespace
WHERE nspname <> 'information_schema'
  AND nspname !~ '^pg_'
ORDER BY nspname;

WITH user_ns AS (
  SELECT oid
  FROM pg_namespace
  WHERE nspname <> 'information_schema'
    AND nspname !~ '^pg_'
)
SELECT jsonb_build_object(
  'relations_all',
    (SELECT count(*) FROM pg_class WHERE relnamespace IN (SELECT oid FROM user_ns)),
  'types',
    (SELECT count(*) FROM pg_type WHERE typnamespace IN (SELECT oid FROM user_ns)),
  'routines',
    (SELECT count(*) FROM pg_proc WHERE pronamespace IN (SELECT oid FROM user_ns)),
  'collations',
    (SELECT count(*) FROM pg_collation WHERE collnamespace IN (SELECT oid FROM user_ns)),
  'conversions',
    (SELECT count(*) FROM pg_conversion WHERE connamespace IN (SELECT oid FROM user_ns)),
  'operators',
    (SELECT count(*) FROM pg_operator WHERE oprnamespace IN (SELECT oid FROM user_ns)),
  'operator_classes',
    (SELECT count(*) FROM pg_opclass WHERE opcnamespace IN (SELECT oid FROM user_ns)),
  'operator_families',
    (SELECT count(*) FROM pg_opfamily WHERE opfnamespace IN (SELECT oid FROM user_ns)),
  'text_search_configs',
    (SELECT count(*) FROM pg_ts_config WHERE cfgnamespace IN (SELECT oid FROM user_ns)),
  'text_search_dictionaries',
    (SELECT count(*) FROM pg_ts_dict WHERE dictnamespace IN (SELECT oid FROM user_ns)),
  'text_search_parsers',
    (SELECT count(*) FROM pg_ts_parser WHERE prsnamespace IN (SELECT oid FROM user_ns)),
  'text_search_templates',
    (SELECT count(*) FROM pg_ts_template WHERE tmplnamespace IN (SELECT oid FROM user_ns)),
  'large_objects',
    (SELECT count(*) FROM pg_largeobject_metadata),
  'event_triggers',
    (SELECT count(*) FROM pg_event_trigger),
  'foreign_servers',
    (SELECT count(*) FROM pg_foreign_server),
  'foreign_data_wrappers',
    (SELECT count(*) FROM pg_foreign_data_wrapper),
  'user_mappings',
    (SELECT count(*) FROM pg_user_mapping),
  'publications',
    (SELECT count(*) FROM pg_publication),
  'subscriptions',
    (SELECT count(*) FROM pg_subscription)
) AS inventory_counts;

-- All non-system relations, including partitioned tables, views and sequences.
SELECT n.nspname AS schema, c.relname, c.relkind,
       pg_get_userbyid(c.relowner) AS owner,
       c.relrowsecurity, c.relforcerowsecurity
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname <> 'information_schema'
  AND n.nspname !~ '^pg_'
ORDER BY n.nspname, c.relkind, c.relname;

SELECT n.nspname AS schema, t.typname, t.typtype
FROM pg_type t
JOIN pg_namespace n ON n.oid = t.typnamespace
WHERE n.nspname <> 'information_schema'
  AND n.nspname !~ '^pg_'
ORDER BY n.nspname, t.typname;

SELECT n.nspname AS schema, p.proname, p.prokind,
       pg_get_userbyid(p.proowner) AS owner,
       p.prosecdef AS security_definer
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname <> 'information_schema'
  AND n.nspname !~ '^pg_'
ORDER BY n.nspname, p.proname;

SELECT extname, extversion, pg_get_userbyid(extowner) AS owner
FROM pg_extension
ORDER BY extname;

SELECT name, version, installed, superuser, trusted
FROM pg_available_extension_versions
WHERE name IN ('citext', 'pg_trgm')
ORDER BY name, version;

SELECT to_regclass('public."_prisma_migrations"') AS migration_ledger,
       to_regclass('public."Service"') AS service_table,
       to_regclass('public."ServiceCategory"') AS category_table,
       to_regclass('public."ResourceImage"') AS image_table,
       to_regclass('public."StoredMedia"') AS media_table;

SELECT rolname, rolcanlogin, rolsuper, rolcreatedb, rolcreaterole,
       rolreplication, rolbypassrls, rolinherit
FROM pg_roles
WHERE rolname IN (
  'postgres', 'aat_dev_owner', 'aat_dev_migrator',
  'aat_dev_app', 'aat_dev_backup'
)
ORDER BY rolname;

SELECT granted.rolname AS granted_role,
       member.rolname AS member_role,
       m.admin_option, m.inherit_option, m.set_option
FROM pg_auth_members m
JOIN pg_roles granted ON granted.oid = m.roleid
JOIN pg_roles member ON member.oid = m.member
WHERE granted.rolname IN (
        'aat_dev_owner', 'aat_dev_migrator', 'aat_dev_app', 'aat_dev_backup'
      )
   OR member.rolname IN (
        'aat_dev_owner', 'aat_dev_migrator', 'aat_dev_app', 'aat_dev_backup'
      );

-- Review collateral ownership before proposing any cluster-wide membership.
SELECT datname, pg_get_userbyid(datdba) AS owner
FROM pg_database
WHERE datname = current_database()
   OR pg_get_userbyid(datdba) IN (
        'aat_dev_owner', 'aat_dev_migrator', 'aat_dev_app', 'aat_dev_backup'
      );

SELECT pg_get_userbyid(defaclrole) AS owner,
       COALESCE(n.nspname, '(all schemas)') AS schema,
       defaclobjtype, defaclacl
FROM pg_default_acl d
LEFT JOIN pg_namespace n ON n.oid = d.defaclnamespace;

-- Only identity/search-path defaults; never arbitrary potentially secret settings.
SELECT COALESCE(d.datname, '(all databases)') AS database,
       COALESCE(r.rolname, '(all roles)') AS role,
       setting
FROM pg_db_role_setting s
LEFT JOIN pg_database d ON d.oid = s.setdatabase
LEFT JOIN pg_roles r ON r.oid = s.setrole
CROSS JOIN LATERAL unnest(s.setconfig) AS settings(setting)
WHERE (d.datname = current_database()
       OR r.rolname IN (
         'aat_dev_owner', 'aat_dev_migrator', 'aat_dev_app', 'aat_dev_backup'
       ))
  AND (setting LIKE 'role=%' OR setting LIKE 'search_path=%');

ROLLBACK;
