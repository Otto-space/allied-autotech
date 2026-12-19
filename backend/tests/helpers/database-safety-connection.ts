import { Client } from "pg";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../../src/generated/prisma/client.js";

/** Privileged rollback-only fixture setup, never the application's connection. */
export async function connectDatabaseSafetyFixture() {
  const e = process.env;
  if (
    e.NODE_ENV !== "test" ||
    e.DEPLOYMENT_ENV !== "local" ||
    e.RUN_DATABASE_TESTS !== "true" ||
    e.RUN_DATABASE_SAFETY_TESTS !== "true" ||
    e.DB_HOST !== "127.0.0.1" ||
    e.DB_PORT !== "5432" ||
    e.DB_NAME !== e.TEST_DB_NAME ||
    !/^aat_reconciliation_[0-9]{8}_[0-9]{6}_[a-f0-9]{8}_test$/.test(e.DB_NAME ?? "") ||
    !e.TEST_DB_SAFETY_USER ||
    !e.TEST_DB_SAFETY_PASSWORD ||
    e.TEST_DB_SAFETY_USER === e.DB_USER
  )
    throw new Error(
      "Database safety fixtures require separate credentials and an explicit fresh isolated local target.",
    );
  const settings = {
    host: "127.0.0.1",
    port: 5432,
    database: e.DB_NAME!,
    user: e.TEST_DB_SAFETY_USER,
    password: e.TEST_DB_SAFETY_PASSWORD,
    ssl: false as const,
    connectionTimeoutMillis: 5000,
  };
  const probe = new Client(settings);
  try {
    await probe.connect();
    const {
      rows: [identity],
    } = await probe.query(`
      SELECT current_database() AS database, current_user AS role,
        host(inet_server_addr()) AS host, inet_server_port() AS port,
        (r.rolsuper OR r.rolcreaterole) AS "canCreateRole",
        (r.rolsuper OR d.datdba = r.oid) AS "canAlterFixture"
      FROM pg_roles r JOIN pg_database d ON d.datname = current_database()
      WHERE r.rolname = current_user`);
    if (
      !identity ||
      identity.database !== e.DB_NAME ||
      identity.role !== settings.user ||
      identity.host !== settings.host ||
      identity.port !== settings.port ||
      !identity.canCreateRole ||
      !identity.canAlterFixture
    )
      throw new Error(
        "Safety fixture target or provisioning authority verification failed before DDL.",
      );
  } finally {
    await probe.end();
  }
  return new PrismaClient({ adapter: new PrismaPg(settings) });
}

/** Check the actual application login, independently of temporary fixture roles. */
export async function assertRestrictedApplicationConnection(prisma: PrismaClient) {
  const [row] = await prisma.$queryRaw<
    Array<{
      database: string;
      role: string;
      host: string;
      port: number;
      elevated: boolean;
      owns: boolean;
      createDatabaseSchema: boolean;
      createPublic: boolean;
      truncate: boolean;
    }>
  >`
    SELECT current_database() AS database, current_user AS role,
      host(inet_server_addr()) AS host, inet_server_port() AS port,
      (r.rolsuper OR r.rolcreatedb OR r.rolcreaterole OR r.rolreplication OR r.rolbypassrls) AS elevated,
      (d.datdba=r.oid OR EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relowner=r.oid)) AS owns,
      has_database_privilege(current_user,current_database(),'CREATE') AS "createDatabaseSchema",
      has_schema_privilege(current_user,'public','CREATE') AS "createPublic",
      EXISTS(SELECT 1 FROM pg_tables t WHERE t.schemaname='public' AND has_table_privilege(current_user,quote_ident(t.schemaname)||'.'||quote_ident(t.tablename),'TRUNCATE')) AS truncate
    FROM pg_roles r JOIN pg_database d ON d.datname=current_database() WHERE r.rolname=current_user`;
  if (
    !row ||
    row.database !== process.env.DB_NAME ||
    row.role !== process.env.DB_USER ||
    row.host !== "127.0.0.1" ||
    row.port !== 5432 ||
    row.elevated ||
    row.owns ||
    row.createDatabaseSchema ||
    row.createPublic ||
    row.truncate
  )
    throw new Error(
      "Actual application connection exceeds the restricted runtime boundary.",
    );
}
