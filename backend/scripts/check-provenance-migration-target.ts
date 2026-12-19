import pg from "pg";
import { databaseSettings, inspectMigrationHistory } from "./lib/database-safety.js";
const e = process.env,
  settings = databaseSettings();
if (
  e["NODE_ENV"] !== "test" ||
  e["DEPLOYMENT_ENV"] !== "local" ||
  settings.DB_HOST !== "127.0.0.1" ||
  settings.DB_PORT !== 5432 ||
  e["TEST_DB_NAME"] !== settings.DB_NAME ||
  !/^aat_reconciliation_[0-9]{8}_[0-9]{6}_[a-f0-9]{8}_test$/.test(settings.DB_NAME) ||
  settings.DB_USER !== "postgres"
)
  throw Error(
    "Provenance migration requires the explicitly selected isolated local target and separate provisioner",
  );
const c = new pg.Client({
  host: settings.DB_HOST,
  port: settings.DB_PORT,
  database: settings.DB_NAME,
  user: settings.DB_USER,
  password: settings.DB_PASSWORD,
  ssl: false,
  connectionTimeoutMillis: 5000,
});
try {
  await c.connect();
  const {
    rows: [r],
  } = await c.query(
    `SELECT current_database() AS db,current_user AS role,host(inet_server_addr()) AS host,inet_server_port() AS port`,
  );
  if (
    r.db !== settings.DB_NAME ||
    r.role !== "postgres" ||
    r.host !== "127.0.0.1" ||
    r.port !== 5432
  )
    throw Error("Actual local migration identity mismatch");
  const {
    rows: [runtime],
  } = await c.query(
    `SELECT (rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls) AS elevated,has_database_privilege(rolname,current_database(),'CREATE') AS ddl FROM pg_roles WHERE rolname='aat_finance_runtime_acceptance_20261218'`,
  );
  if (!runtime || runtime.elevated || runtime.ddl)
    throw Error("Application runtime privilege verification failed");
} finally {
  await c.end();
}
const history = await inspectMigrationHistory(settings);
if (
  history.empty ||
  history.pending.some((name) => name !== "20261218203000_financial_provenance_review")
)
  throw Error(
    "Only the reviewed new provenance migration may be pending; refusing history replay or other migrations",
  );
console.log(
  `Verified local isolated identity and runtime separation. Pending provenance migrations: ${history.pending.length}. No migration applied by this check.`,
);
