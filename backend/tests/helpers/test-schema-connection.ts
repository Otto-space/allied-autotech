import { Client } from "pg";

const identitySql = `SELECT current_database() AS database, current_user AS role,
  host(inet_server_addr()) AS host, inet_server_port() AS port,
  has_database_privilege(current_user, current_database(), 'CREATE') AS "canCreate",
  (r.rolsuper OR r.rolcreatedb OR r.rolcreaterole OR r.rolreplication OR r.rolbypassrls) AS elevated,
  d.datdba = r.oid AS "ownsDatabase"
  FROM pg_roles r JOIN pg_database d ON d.datname = current_database()
  WHERE r.rolname = current_user`;

/** Local test DDL only. Never falls back to application or production credentials. */
export async function connectTestSchemaSetup() {
  const e = process.env;
  const database = e.TEST_DB_NAME;
  const port = Number(e.DB_PORT);
  if (
    e.NODE_ENV !== "test" ||
    e.DEPLOYMENT_ENV !== "local" ||
    e.RUN_DATABASE_TESTS !== "true" ||
    e.DB_HOST !== "127.0.0.1" ||
    !Number.isInteger(port) ||
    port < 1 ||
    port > 65535 ||
    e.TEST_DB_PORT !== String(port) ||
    !database ||
    !/^[A-Za-z0-9_]+_(test|ci)$/.test(database) ||
    e.DB_NAME !== database ||
    !e.DB_USER ||
    !e.DB_PASSWORD ||
    !e.TEST_DB_ADMIN_USER ||
    !e.TEST_DB_ADMIN_PASSWORD ||
    e.TEST_DB_ADMIN_USER === e.DB_USER
  ) {
    throw new Error(
      "Test schema setup requires explicit separate credentials and a matching local isolated target/port.",
    );
  }
  const common = {
    host: "127.0.0.1",
    port,
    database,
    ssl: false as const,
    connectionTimeoutMillis: 5000,
    statement_timeout: 10000,
  };
  const setup = new Client({
    ...common,
    user: e.TEST_DB_ADMIN_USER,
    password: e.TEST_DB_ADMIN_PASSWORD,
  });
  const runtime = new Client({ ...common, user: e.DB_USER, password: e.DB_PASSWORD });
  const verify = async (client: Client, role: string, canCreate: boolean) => {
    const { rows } = await client.query(identitySql);
    const row = rows[0];
    if (
      !row ||
      row.database !== database ||
      row.role !== role ||
      row.host !== "127.0.0.1" ||
      row.port !== port ||
      row.canCreate !== canCreate ||
      row.elevated ||
      row.ownsDatabase
    ) {
      throw new Error(
        "Test database identity or least-privilege verification failed before DDL.",
      );
    }
  };
  try {
    await setup.connect();
    await verify(setup, e.TEST_DB_ADMIN_USER, true);
    try {
      await runtime.connect();
      await verify(runtime, e.DB_USER, false);
    } finally {
      await runtime.end();
    }
    return setup;
  } catch (error) {
    await setup.end();
    throw error;
  }
}
