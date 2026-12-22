import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const migration = "20261218203000_financial_provenance_review";
const runtime = "aat_finance_runtime_acceptance_20261218";
const directory = fileURLToPath(new URL("../prisma/migrations/", import.meta.url));
const evidence = "FinancialProvenanceEvidence";
const decision = "FinancialProvenanceDecision";
const functions = [
  "preserve_financial_provenance_evidence",
  "preserve_financial_provenance_decision",
  "guard_financial_provenance_transition",
];
const indexes = [
  [evidence, evidence + "_pkey", true, ["id"]],
  [evidence, evidence + "_uploadObjectKey_key", true, ["uploadObjectKey"]],
  [evidence, evidence + "_sealedObjectKey_key", true, ["sealedObjectKey"]],
  [
    evidence,
    evidence + "_recordType_recordId_createdAt_idx",
    false,
    ["recordType", "recordId", "createdAt"],
  ],
  [decision, decision + "_pkey", true, ["id"]],
  [decision, decision + "_commandId_key", true, ["commandId"]],
  [decision, decision + "_auditId_key", true, ["auditId"]],
  [
    decision,
    decision + "_recordType_recordId_recordVersion_key",
    true,
    ["recordType", "recordId", "recordVersion"],
  ],
  [
    decision,
    decision + "_recordType_recordId_createdAt_idx",
    false,
    ["recordType", "recordId", "createdAt"],
  ],
];
const triggers = [
  [decision, decision + "_immutable", functions[1], 27, ""],
  [evidence, evidence + "_immutable", functions[0], 27, ""],
  [decision, decision + "_no_truncate", functions[1], 34, ""],
  [evidence, evidence + "_no_truncate", functions[1], 34, ""],
  ["Payment", "Payment_provenance_transition", functions[2], 19, "reportingScope"],
  ["Invoice", "Invoice_provenance_transition", functions[2], 19, "reportingScope"],
];

function requireFact(condition, message) {
  if (!condition) throw new Error(message);
}

export function assertEnvironment(e, mode) {
  requireFact(
    mode === "history" || mode === "history-after" || mode === "runtime",
    "Invalid verification mode",
  );
  requireFact(
    e.NODE_ENV === "test" &&
      e.DEPLOYMENT_ENV === "local" &&
      e.RUN_DATABASE_TESTS === "true" &&
      e.RUN_PROVENANCE_DATABASE_TESTS === "true" &&
      e.DB_HOST === "127.0.0.1" &&
      e.DB_PORT === "5432" &&
      e.DB_SSL_MODE === "disable" &&
      e.DB_NAME === e.TEST_DB_NAME &&
      /^aat_reconciliation_[0-9]{8}_[0-9]{6}_[a-f0-9]{8}_test$/.test(e.DB_NAME ?? "") &&
      e.DB_USER === (mode === "runtime" ? runtime : "postgres") &&
      Boolean(e.DB_PASSWORD),
    "Explicit isolated local database and separate verified login required",
  );
}

export function assertIdentity(row, e) {
  requireFact(
    row?.database === e.DB_NAME &&
      row.role === e.DB_USER &&
      row.host === "127.0.0.1" &&
      row.port === 5432 &&
      row.read_only === "on",
    "Actual read-only database identity mismatch",
  );
}

export function loadMigrations(dir = directory) {
  return new Map(
    readdirSync(dir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map(({ name }) => {
        const bytes = readFileSync(join(dir, name, "migration.sql"));
        return [
          name,
          {
            checksum: createHash("sha256").update(bytes).digest("hex"),
            sql: bytes.toString("utf8"),
          },
        ];
      }),
  );
}

export function verifyHistory(local, rows) {
  requireFact(local.has(migration), "Reviewed provenance migration SQL is missing");
  const completed = new Set();
  for (const row of rows) {
    const name = row.migration_name;
    requireFact(
      local.get(name)?.checksum === row.checksum,
      "Migration checksum mismatch or unknown migration: " + name,
    );
    if (row.rolled_back_at !== null) {
      requireFact(name !== migration, "Provenance migration has a rolled-back attempt");
      continue;
    }
    requireFact(
      row.finished_at !== null && row.finished_at !== undefined,
      "Unresolved migration failure: " + name,
    );
    requireFact(!completed.has(name), "Duplicate completed migration: " + name);
    completed.add(name);
  }
  requireFact(
    completed.has(migration),
    "Provenance migration is not successfully completed",
  );
  requireFact(completed.size === local.size, "Baseline has pending migrations");
  return {
    completedMigrations: completed.size,
    provenanceChecksum: local.get(migration).checksum,
    pendingMigrations: 0,
  };
}

const normalizeBody = (body) => body.replaceAll("\r\n", "\n").trim();

export function verifyObjects(sql, data) {
  for (const table of [evidence, decision, "Payment", "Invoice"])
    requireFact(
      data.tables.some((r) => r.name === table && r.kind === "r"),
      "Required table missing: " + table,
    );
  for (const [table, name, unique, columns] of indexes) {
    // PostgreSQL identifiers are limited to 63 bytes.
    const row = data.indexes.find(
      (r) => r.table === table && r.name === name.slice(0, 63),
    );
    requireFact(
      row?.valid === true &&
        row.ready === true &&
        row.live === true &&
        row.unique === unique &&
        row.plain === true &&
        row.method === "btree" &&
        JSON.stringify(row.columns) === JSON.stringify(columns),
      "Missing or incorrect index: " + name,
    );
  }
  for (const [table, name, functionName, event, columns] of triggers) {
    const row = data.triggers.find((r) => r.table === table && r.name === name);
    requireFact(
      row?.enabled === "O" || row?.enabled === "A",
      "Missing or disabled trigger: " + name,
    );
    requireFact(
      row.function_name === functionName &&
        row.function_schema === "public" &&
        row.type === event &&
        row.columns === columns &&
        row.plain === true,
      "Incorrect trigger definition: " + name,
    );
  }
  for (const name of functions) {
    const expected = sql.match(
      new RegExp(
        'CREATE FUNCTION "' + name + '"\\(\\)[\\s\\S]*?AS \\$\\$([\\s\\S]*?)\\$\\$;',
      ),
    )?.[1];
    const row = data.functions.find((r) => r.name === name);
    requireFact(
      expected &&
        row &&
        row.language === "plpgsql" &&
        row.safe === true &&
        normalizeBody(row.body) === normalizeBody(expected),
      "Incorrect provenance trigger function: " + name,
    );
  }
  return {
    requiredIndexes: indexes.length,
    requiredTriggers: triggers.length,
    requiredFunctions: functions.length,
  };
}

export function verifyRuntime(row) {
  for (const field of [
    "elevated",
    "owns",
    "create_db",
    "create_schema",
    "truncate",
    "migration_access",
    "trigger_privilege",
  ])
    requireFact(row?.[field] === false, "Restricted runtime boundary failed: " + field);
  requireFact(
    row.can_login === true && row.provenance_access === true,
    "Restricted runtime lacks required ordinary access",
  );
}

export function verifyEmpty(rows) {
  for (const row of rows)
    requireFact(
      row.populated === false,
      "Baseline already contains records: " + row.table,
    );
}

async function queryObjects(c) {
  const { rows: tables } = await c.query(`
    SELECT c.relname AS name,c.relkind AS kind FROM pg_class c
    JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public'`);
  const { rows: indexes } = await c.query(`
    SELECT t.relname AS "table", x.relname AS name, i.indisunique AS "unique",
      i.indisvalid AS valid, i.indisready AS ready, i.indislive AS live,
      i.indpred IS NULL AND i.indexprs IS NULL AND i.indnatts=i.indnkeyatts AS plain,
      am.amname AS method,
      ARRAY(SELECT a.attname::text FROM unnest(i.indkey) WITH ORDINALITY k(attnum,ord)
        JOIN pg_attribute a ON a.attrelid=t.oid AND a.attnum=k.attnum ORDER BY k.ord) AS columns
    FROM pg_index i JOIN pg_class t ON t.oid=i.indrelid JOIN pg_class x ON x.oid=i.indexrelid
    JOIN pg_namespace n ON n.oid=t.relnamespace JOIN pg_am am ON am.oid=x.relam
    WHERE n.nspname='public'`);
  const { rows: triggers } = await c.query(`
    SELECT t.relname AS "table",g.tgname AS name,g.tgenabled AS enabled,g.tgtype::int AS type,
      p.proname AS function_name,pn.nspname AS function_schema,
      COALESCE((SELECT string_agg(a.attname,',' ORDER BY k.ord)
        FROM unnest(g.tgattr) WITH ORDINALITY k(attnum,ord)
        JOIN pg_attribute a ON a.attrelid=t.oid AND a.attnum=k.attnum),'') AS columns,
      g.tgqual IS NULL AND g.tgnargs=0 AND NOT g.tgisinternal AS plain
    FROM pg_trigger g JOIN pg_class t ON t.oid=g.tgrelid JOIN pg_namespace n ON n.oid=t.relnamespace
    JOIN pg_proc p ON p.oid=g.tgfoid JOIN pg_namespace pn ON pn.oid=p.pronamespace
    WHERE n.nspname='public'`);
  const { rows: functions } = await c.query(`
    SELECT p.proname AS name,p.prosrc AS body,l.lanname AS language,
      NOT p.prosecdef AND p.proconfig IS NULL AND p.prorettype='trigger'::regtype AS safe
    FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace JOIN pg_language l ON l.oid=p.prolang
    WHERE n.nspname='public' AND p.pronargs=0`);
  return { tables, indexes, triggers, functions };
}

async function inspect(mode, e) {
  assertEnvironment(e, mode);
  const { default: pg } = await import("pg");
  const c = new pg.Client({
    host: "127.0.0.1",
    port: 5432,
    database: e.DB_NAME,
    user: e.DB_USER,
    password: e.DB_PASSWORD,
    ssl: false,
    connectionTimeoutMillis: 5000,
    statement_timeout: 15000,
    options: "-c default_transaction_read_only=on -c search_path=pg_catalog,public",
  });
  try {
    await c.connect();
    await c.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    const {
      rows: [identity],
    } = await c.query(`
      SELECT current_database() AS database,current_user AS role,
      host(inet_server_addr()) AS host,inet_server_port() AS port,
      current_setting('transaction_read_only') AS read_only`);
    assertIdentity(identity, e);
    if (mode !== "runtime") {
      const local = loadMigrations();
      const { rows } = await c.query(
        'SELECT id,migration_name,checksum,started_at,finished_at,rolled_back_at,applied_steps_count FROM public."_prisma_migrations" ORDER BY id',
      );
      const history = verifyHistory(local, rows);
      const historyFingerprint = createHash("sha256")
        .update(JSON.stringify(rows))
        .digest("hex");
      const objects = verifyObjects(local.get(migration).sql, await queryObjects(c));
      // Fresh baseline only: no prior financial records, identities, or provenance fixtures.
      const tables = [
        "User",
        "CustomerProfile",
        "Booking",
        "ServiceQuote",
        "WorkOrder",
        "Order",
        "PartsQuote",
        "Payment",
        "Invoice",
        "Refund",
        "PaymentAttempt",
        "PaymentLedgerEntry",
        "PaymentDispute",
        "PaymentReconciliationRun",
        "PaymentReconciliationItem",
        evidence,
        decision,
      ];
      const counts = [];
      for (const table of mode === "history" ? tables : []) {
        const {
          rows: [row],
        } = await c.query(
          "SELECT EXISTS(SELECT 1 FROM public." +
            pg.escapeIdentifier(table) +
            ") AS populated",
        );
        counts.push({ table, populated: row.populated });
      }
      verifyEmpty(counts);
      console.log(
        JSON.stringify({
          check: mode === "history" ? "provenance-history" : "provenance-history-after",
          ...identity,
          ...history,
          historyFingerprint,
          ...objects,
          emptyCriticalTables: counts.length,
          migrationsApplied: 0,
        }),
      );
    } else {
      const {
        rows: [privileges],
      } = await c.query(`
        SELECT r.rolcanlogin AS can_login,
          EXISTS(SELECT 1 FROM pg_roles x WHERE pg_has_role(r.oid,x.oid,'MEMBER') AND
            (x.rolsuper OR x.rolcreatedb OR x.rolcreaterole OR x.rolreplication OR x.rolbypassrls)) AS elevated,
          (pg_has_role(r.oid,d.datdba,'MEMBER') OR EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND pg_has_role(r.oid,c.relowner,'MEMBER'))
            OR EXISTS(SELECT 1 FROM pg_namespace n WHERE n.nspname='public' AND pg_has_role(r.oid,n.nspowner,'MEMBER'))) AS owns,
          has_database_privilege(current_user,current_database(),'CREATE') AS create_db,
          has_schema_privilege(current_user,'public','CREATE') AS create_schema,
          EXISTS(SELECT 1 FROM pg_tables t WHERE t.schemaname='public' AND has_table_privilege(current_user,quote_ident(t.schemaname)||'.'||quote_ident(t.tablename),'TRUNCATE')) AS truncate,
          has_table_privilege(current_user,'public._prisma_migrations','SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') AS migration_access,
          EXISTS(SELECT 1 FROM pg_tables t WHERE t.schemaname='public' AND has_table_privilege(current_user,quote_ident(t.schemaname)||'.'||quote_ident(t.tablename),'TRIGGER')) AS trigger_privilege,
          has_table_privilege(current_user,'public."FinancialProvenanceEvidence"','SELECT') AND
          has_table_privilege(current_user,'public."FinancialProvenanceEvidence"','INSERT') AND
          has_table_privilege(current_user,'public."FinancialProvenanceEvidence"','UPDATE') AND
          has_table_privilege(current_user,'public."FinancialProvenanceDecision"','SELECT') AND
          has_table_privilege(current_user,'public."FinancialProvenanceDecision"','INSERT') AS provenance_access
        FROM pg_roles r JOIN pg_database d ON d.datname=current_database() WHERE r.rolname=current_user`);
      verifyRuntime(privileges);
      console.log(
        JSON.stringify({
          check: "provenance-runtime",
          ...identity,
          ...privileges,
          migrationsApplied: 0,
        }),
      );
    }
  } finally {
    await c.end();
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  try {
    await inspect(process.argv[2], process.env);
  } catch (error) {
    console.error("Provenance verification failed:", error.message);
    process.exitCode = 1;
  }
}
