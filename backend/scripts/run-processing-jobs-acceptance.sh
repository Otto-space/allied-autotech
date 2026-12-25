#!/usr/bin/env bash
set -Eeuo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$ROOT/backend"
STAMP="$(date -u +%Y%m%d_%H%M%S)"
SUFFIX="$(openssl rand -hex 4)"
DB_NAME="aat_workjobs_"$STAMP"_"$SUFFIX"_test"
ADMIN_ROLE="aat_wj_admin_$SUFFIX"
RUNTIME_ROLE="aat_wj_runtime_$SUFFIX"
ADMIN_PASSWORD="$(openssl rand -hex 32)"
RUNTIME_PASSWORD="$(openssl rand -hex 32)"
HARNESS_TOKEN="$(openssl rand -hex 32)"
HARNESS_TOKEN_HASH="$(printf '%s' "$HARNESS_TOKEN" | sha256sum | cut -d' ' -f1)"
DB_HOST=127.0.0.1
DB_PORT=5432
ARTIFACT_DIR="$(printenv ACCEPTANCE_ARTIFACT_DIR || true)"
[[ -n "$ARTIFACT_DIR" ]] || ARTIFACT_DIR="/tmp/allied-processing-jobs-$SUFFIX"
mkdir -p "$ARTIFACT_DIR"
ADMIN_HOST="$(printenv ACCEPTANCE_ADMIN_HOST || printenv PGHOST || echo 127.0.0.1)"
ADMIN_PORT="$(printenv ACCEPTANCE_ADMIN_PORT || printenv PGPORT || echo 5432)"
ADMIN_USER="$(printenv ACCEPTANCE_ADMIN_USER || printenv PGUSER || echo postgres)"
ADMIN_PASSWORD_BOOT="$(printenv ACCEPTANCE_ADMIN_PASSWORD || printenv PGPASSWORD || true)"
ADMIN_DATABASE="$(printenv ACCEPTANCE_ADMIN_DATABASE || echo postgres)"
created_db=false; created_admin=false; created_runtime=false
admin_psql() { PGPASSWORD="$ADMIN_PASSWORD_BOOT" psql -h "$ADMIN_HOST" -p "$ADMIN_PORT" -U "$ADMIN_USER" -d "$ADMIN_DATABASE" -v ON_ERROR_STOP=1 "$@"; }
admin_db_psql() { PGPASSWORD="$ADMIN_PASSWORD_BOOT" psql -h "$ADMIN_HOST" -p "$ADMIN_PORT" -U "$ADMIN_USER" -d "$DB_NAME" -v ON_ERROR_STOP=1 "$@"; }
runtime_psql() { PGPASSWORD="$RUNTIME_PASSWORD" psql -h "$DB_HOST" -p "$DB_PORT" -U "$RUNTIME_ROLE" -d "$DB_NAME" -v ON_ERROR_STOP=1 "$@"; }
on_error() { status=$?; printf 'status=%s\ndatabase=%s\nadmin_role_created=%s\nruntime_role_created=%s\ndatabase_created=%s\ncleanup_attempted=false\n' "$status" "$DB_NAME" "$created_admin" "$created_runtime" "$created_db" > "$ARTIFACT_DIR/failure-evidence.txt"; echo "Failed; preserving harness-owned DB/roles for inspection: $ARTIFACT_DIR"; exit "$status"; }
trap on_error ERR
command -v psql >/dev/null
command -v openssl >/dev/null
[[ "$(printenv EMAIL_DELIVERY_ENABLED || echo false)" == false ]]
[[ "$(printenv SMS_DELIVERY_ENABLED || echo false)" == false ]]
[[ "$(printenv PAYSTACK_MODE || echo disabled)" == disabled ]]
[[ "$(printenv MONNIFY_MODE || echo disabled)" == disabled ]]

echo "=== CREATE ISOLATED DATABASE AND ROLES ==="
admin_psql <<SQL
CREATE ROLE "$ADMIN_ROLE" LOGIN PASSWORD '$ADMIN_PASSWORD' NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
CREATE ROLE "$RUNTIME_ROLE" LOGIN PASSWORD '$RUNTIME_PASSWORD' NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
SQL
created_admin=true; created_runtime=true
admin_psql -c "CREATE DATABASE \"$DB_NAME\" OWNER \"$ADMIN_ROLE\" TEMPLATE template0 ENCODING 'UTF8';"
created_db=true

export NODE_ENV=test DEPLOYMENT_ENV=local DB_HOST DB_PORT DB_NAME
export TEST_DB_NAME="$DB_NAME" DB_USER="$ADMIN_ROLE" DB_PASSWORD="$ADMIN_PASSWORD"
export DB_SSL_MODE=disable CONFIRM_EMPTY_MIGRATION_DATABASE=true
export EMAIL_DELIVERY_ENABLED=false SMS_DELIVERY_ENABLED=false
export PAYSTACK_MODE=disabled PAYSTACK_LIVE_ENABLED=false MONNIFY_MODE=disabled MONNIFY_LIVE_ENABLED=false
npm run prisma:generate 2>&1 | tee "$ARTIFACT_DIR/prisma-generate.log"
npm run test:migrations 2>&1 | tee "$ARTIFACT_DIR/migration-replay.log"

echo "=== GRANT RESTRICTED RUNTIME ROLE ==="
admin_db_psql <<SQL
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT CONNECT ON DATABASE "$DB_NAME" TO "$RUNTIME_ROLE";
GRANT USAGE ON SCHEMA public TO "$RUNTIME_ROLE";
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO "$RUNTIME_ROLE";
REVOKE TRUNCATE, REFERENCES, TRIGGER ON ALL TABLES IN SCHEMA public FROM "$RUNTIME_ROLE";
GRANT USAGE, SELECT, UPDATE ON ALL SEQUENCES IN SCHEMA public TO "$RUNTIME_ROLE";
REVOKE ALL PRIVILEGES ON TABLE public."_prisma_migrations" FROM "$RUNTIME_ROLE";
ALTER DEFAULT PRIVILEGES FOR ROLE "$ADMIN_ROLE" IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO "$RUNTIME_ROLE";
ALTER DEFAULT PRIVILEGES FOR ROLE "$ADMIN_ROLE" IN SCHEMA public GRANT USAGE, SELECT, UPDATE ON SEQUENCES TO "$RUNTIME_ROLE";
SQL

PGPASSWORD="$ADMIN_PASSWORD" psql -h "$DB_HOST" -p "$DB_PORT" -U "$ADMIN_ROLE" -d "$DB_NAME" -v ON_ERROR_STOP=1 <<SQL
CREATE TABLE public._workspace_acceptance_harness (
  id smallint PRIMARY KEY CHECK (id = 1),
  token_hash char(64) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
INSERT INTO public._workspace_acceptance_harness (id, token_hash) VALUES (1, '$HARNESS_TOKEN_HASH');
GRANT SELECT ON TABLE public._workspace_acceptance_harness TO "$RUNTIME_ROLE";
SQL

IDENTITY="$(runtime_psql -At -c "SELECT row_to_json(x)::text FROM (SELECT current_database() AS database,host(inet_server_addr()) AS host,inet_server_port() AS port,current_user AS role,r.rolsuper AS superuser,r.rolcreatedb AS createdb,r.rolcreaterole AS createrole,r.rolreplication AS replication,r.rolbypassrls AS bypassrls,(pg_has_role(current_user,d.datdba,'MEMBER') OR d.datdba=r.oid) AS owns_database,has_database_privilege(current_user,current_database(),'CREATE') AS database_create,has_schema_privilege(current_user,'public','CREATE') AS schema_create,EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind IN ('r','p') AND c.relowner=r.oid) AS owns_tables,EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind IN ('r','p') AND has_table_privilege(r.oid,c.oid,'TRUNCATE')) AS truncate,COALESCE((SELECT token_hash FROM public._workspace_acceptance_harness WHERE id=1),'') AS harness_token_hash FROM pg_roles r JOIN pg_database d ON d.datname=current_database() WHERE r.rolname=current_user) x;")"
printf '%s\n' "$IDENTITY" > "$ARTIFACT_DIR/database-privileges.json"
EXPECTED_SERVER_HOST="$(admin_db_psql -At -c 'SELECT host(inet_server_addr());')"
[[ -n "$EXPECTED_SERVER_HOST" ]]
export EXPECTED_SERVER_HOST
export IDENTITY DB_NAME RUNTIME_ROLE HARNESS_TOKEN_HASH
node -e 'const x=JSON.parse(process.env.IDENTITY),f=["superuser","createdb","createrole","replication","bypassrls","owns_database","database_create","schema_create","owns_tables","truncate"];if(x.database!==process.env.DB_NAME||x.host!==process.env.EXPECTED_SERVER_HOST||Number(x.port)!==5432||x.role!==process.env.RUNTIME_ROLE||x.harness_token_hash!==process.env.HARNESS_TOKEN_HASH||f.some(k=>x[k]!==false)){console.error(x);process.exit(1)}'

export DB_USER="$RUNTIME_ROLE" DB_PASSWORD="$RUNTIME_PASSWORD"
export RUN_DATABASE_TESTS=true RUN_PROVISIONED_WORKSPACE_TESTS=true
export WORKSPACE_ACCEPTANCE_EXPECTED_DATABASE="$DB_NAME"
export WORKSPACE_ACCEPTANCE_EXPECTED_HOST="$EXPECTED_SERVER_HOST"
export WORKSPACE_ACCEPTANCE_EXPECTED_PORT="$DB_PORT"
export WORKSPACE_ACCEPTANCE_EXPECTED_RUNTIME_ROLE="$RUNTIME_ROLE"
export WORKSPACE_ACCEPTANCE_HARNESS_TOKEN="$HARNESS_TOKEN"
export WORK_STAFF_WORKFORCE_FIXTURES="$ARTIFACT_DIR/work-staff-workforce-fixtures.json"
export WORK_JOBS_FIXTURES="$ARTIFACT_DIR/work-processing-jobs-fixtures.json"

echo "=== PROVISION AND VERIFY SYNTHETIC WORKFORCE FIXTURES ==="
node node_modules/tsx/dist/cli.mjs scripts/provision-processing-jobs-workforce-fixtures.ts 2>&1 | tee "$ARTIFACT_DIR/workforce-fixtures.log"
[[ -s "$WORK_STAFF_WORKFORCE_FIXTURES" ]]

echo "=== RUN SIX PROCESSING-JOB SCENARIOS ==="
node node_modules/vitest/vitest.mjs run tests/integration/work-processing-jobs.test.ts --reporter=json --outputFile="$ARTIFACT_DIR/processing-report.json" --maxWorkers=1 2>&1 | tee "$ARTIFACT_DIR/processing.log"
node -e 'const r=require(process.argv[1]),s=r.numPendingTests??r.numSkippedTests??(r.testResults||[]).reduce((n,x)=>n+(x.assertionResults||[]).filter(t=>["pending","skipped"].includes(t.status)).length,0);if(r.numPassedTests!==6||r.numFailedTests!==0||s!==0){console.error({passed:r.numPassedTests,failed:r.numFailedTests,skipped:s});process.exit(1)}' "$ARTIFACT_DIR/processing-report.json"

echo "=== VERIFY PRESERVATION, MANIFEST RECORDS, DELIVERY AND SESSIONS ==="
export ACCEPTANCE_DB_NAME="$DB_NAME" ACCEPTANCE_RUNTIME_ROLE="$RUNTIME_ROLE" ACCEPTANCE_RUNTIME_PASSWORD="$RUNTIME_PASSWORD" ACCEPTANCE_ARTIFACT_DIR="$ARTIFACT_DIR"
node --input-type=module <<'NODE'
import {readFileSync,writeFileSync,existsSync} from "node:fs";
import {join} from "node:path";
import pg from "pg";
const d=process.env.ACCEPTANCE_ARTIFACT_DIR;
const w=JSON.parse(readFileSync(join(d,"work-staff-workforce-fixtures.json"),"utf8"));
const j=JSON.parse(readFileSync(join(d,"work-processing-jobs-fixtures.json"),"utf8"));
const pp=join(d,"work-processing-jobs-preservation.json");
if(!existsSync(pp)) throw new Error("Missing preservation receipt");
const preservation=JSON.parse(readFileSync(pp,"utf8"));
const wi=[w.owner,w.staffId,w.adminId,w.inactiveId,w.missingId];
if(wi.some(x=>typeof x!=="string")||!Array.isArray(j.ids)||j.ids.length!==28) throw new Error("Invalid fixture manifest");
const c=new pg.Client({host:"127.0.0.1",port:5432,database:process.env.ACCEPTANCE_DB_NAME,user:process.env.ACCEPTANCE_RUNTIME_ROLE,password:process.env.ACCEPTANCE_RUNTIME_PASSWORD});
await c.connect();
const q=await Promise.all([
 c.query('SELECT count(*)::int n FROM "User" WHERE id=ANY($1::uuid[])',[wi.concat([j.admin])]),
 c.query('SELECT count(*)::int n FROM "Branch" WHERE id=ANY($1::uuid[])',[[w.branchId,w.secondBranch]]),
 c.query('SELECT count(*)::int n FROM "OutboxEvent" WHERE id=ANY($1::uuid[])',[j.ids.concat([j.notificationJob,j.mismatchedJob])]),
 c.query('SELECT count(*)::int n FROM "PaymentWebhookEvent" WHERE id=ANY($1::uuid[])',[j.ids]),
 c.query('SELECT count(*)::int n FROM "NotificationDelivery" WHERE id=$1::uuid AND status=$2 AND "deliveredAt" IS NULL',[j.deliveryId,"PENDING"]),
 c.query('SELECT count(*)::int n FROM "Session" WHERE "userId"=ANY($1::uuid[])',[wi.concat([j.admin])])
]);
await c.end();
const v={workforceUsers:q[0].rows[0].n,workforceBranches:q[1].rows[0].n,processingOutbox:q[2].rows[0].n,processingWebhooks:q[3].rows[0].n,pendingUndelivered:q[4].rows[0].n,ownedSessionsRemaining:q[5].rows[0].n,preservation};
if(v.workforceUsers!==6||v.workforceBranches!==2||v.processingOutbox!==30||v.processingWebhooks!==28||v.pendingUndelivered!==1||v.ownedSessionsRemaining!==0||preservation.originalRowsUnchanged!==true||preservation.ownedSessionsRemaining!==0) throw new Error("Post-test verification failed: "+JSON.stringify(v));
writeFileSync(join(d,"post-test-verification.json"),JSON.stringify(v,null,2)+"\n");
NODE

MIGRATIONS="$(PGPASSWORD="$ADMIN_PASSWORD" psql -h "$DB_HOST" -p "$DB_PORT" -U "$ADMIN_ROLE" -d "$DB_NAME" -At -v ON_ERROR_STOP=1 -c 'SELECT count(*) FROM "_prisma_migrations" WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL')"
printf '{"appliedMigrations":%s}\n' "$MIGRATIONS" > "$ARTIFACT_DIR/migrations.json"
echo "=== DROP ONLY HARNESS-OWNED RESOURCES ==="
admin_psql -c "DROP DATABASE \"$DB_NAME\" WITH (FORCE);"; created_db=false
admin_psql -c "DROP ROLE \"$RUNTIME_ROLE\";"; created_runtime=false
admin_psql -c "DROP ROLE \"$ADMIN_ROLE\";"; created_admin=false
LEFT="$(admin_psql -At -c "SELECT count(*) FROM pg_roles WHERE rolname IN ('$RUNTIME_ROLE','$ADMIN_ROLE')")"
[[ "$LEFT" == 0 ]]
printf '{"database":"%s","databaseDropped":true,"runtimeRole":"%s","runtimeRoleDropped":true,"schemaAdministrationRole":"%s","schemaAdministrationRoleDropped":true,"remainingOwnedRoles":0}\n' "$DB_NAME" "$RUNTIME_ROLE" "$ADMIN_ROLE" > "$ARTIFACT_DIR/cleanup-evidence.json"
printf '{"database":"%s","host":"%s","port":%s,"workforceFixtureIdentities":5,"processingJobTests":{"passed":6,"failed":0,"skipped":0},"appliedMigrations":%s,"cleanup":"verified","externalDelivery":"disabled","paymentProviders":"disabled"}\n' "$DB_NAME" "$DB_HOST" "$DB_PORT" "$MIGRATIONS" > "$ARTIFACT_DIR/acceptance-summary.json"
trap - ERR
echo "PROCESSING JOBS ACCEPTANCE PASSED; evidence: $ARTIFACT_DIR"
