import assert from "node:assert/strict";
import { test } from "node:test";
import {
  assertEnvironment,
  assertIdentity,
  loadMigrations,
  verifyHistory,
  verifyObjects,
  verifyRuntime,
  verifyEmpty,
} from "./provenance-acceptance-guard.mjs";

const name = "20261218203000_financial_provenance_review";
const migration = loadMigrations().get(name);
const local = new Map([
  ["another_migration", { checksum: "a".repeat(64) }],
  [name, migration],
]);
const history = () =>
  [...local].map(([migration_name, v]) => ({
    migration_name,
    checksum: v.checksum,
    finished_at: new Date(),
    rolled_back_at: null,
  }));
const e = {
  NODE_ENV: "test",
  DEPLOYMENT_ENV: "local",
  RUN_DATABASE_TESTS: "true",
  RUN_PROVENANCE_DATABASE_TESTS: "true",
  DB_HOST: "127.0.0.1",
  DB_PORT: "5432",
  DB_SSL_MODE: "disable",
  DB_NAME: "aat_reconciliation_20261222_140050_4cb85e99_test",
  TEST_DB_NAME: "aat_reconciliation_20261222_140050_4cb85e99_test",
  DB_USER: "postgres",
  DB_PASSWORD: "test-only",
};
const identity = {
  database: e.DB_NAME,
  role: e.DB_USER,
  host: "127.0.0.1",
  port: 5432,
  read_only: "on",
};
const restricted = {
  elevated: false,
  owns: false,
  create_db: false,
  create_schema: false,
  truncate: false,
  migration_access: false,
  trigger_privilege: false,
  can_login: true,
  provenance_access: true,
};

function objects() {
  const sql = migration.sql;
  const tables = [
    "FinancialProvenanceEvidence",
    "FinancialProvenanceDecision",
    "Payment",
    "Invoice",
  ].map((name) => ({ name, kind: "r" }));
  const index = (table, name, unique, columns) => ({
    table,
    name: name.slice(0, 63),
    unique,
    columns,
    valid: true,
    ready: true,
    live: true,
    plain: true,
    method: "btree",
  });
  const indexes = tables
    .slice(0, 2)
    .map(({ name }) => index(name, name + "_pkey", true, ["id"]));
  for (const m of sql.matchAll(
    /CREATE (UNIQUE )?INDEX "([^"]+)" ON "([^"]+)"\(([^)]+)\);/g,
  ))
    indexes.push(
      index(
        m[3],
        m[2],
        !!m[1],
        [...m[4].matchAll(/"([^"]+)"/g)].map((v) => v[1]),
      ),
    );
  const functions = [
    ...sql.matchAll(
      /CREATE FUNCTION "([^"]+)"\(\) RETURNS trigger LANGUAGE plpgsql AS \$\$([\s\S]*?)\$\$;/g,
    ),
  ].map((m) => ({
    name: m[1],
    body: m[2],
    language: "plpgsql",
    safe: true,
  }));
  const triggers = [
    ...sql.matchAll(
      /CREATE TRIGGER "([^"]+)" BEFORE (UPDATE OR DELETE|TRUNCATE|UPDATE OF "reportingScope") ON "([^"]+)" FOR EACH (ROW|STATEMENT) EXECUTE FUNCTION "([^"]+)"\(\);/g,
    ),
  ].map((m) => ({
    table: m[3],
    name: m[1],
    function_name: m[5],
    function_schema: "public",
    type: { "UPDATE OR DELETE": 27, TRUNCATE: 34, 'UPDATE OF "reportingScope"': 19 }[
      m[2]
    ],
    columns: m[2].startsWith("UPDATE OF") ? "reportingScope" : "",
    enabled: "O",
    plain: true,
  }));
  return { tables, indexes, functions, triggers };
}

test("accepts explicitly isolated history and runtime modes", () => {
  assertEnvironment(e, "history");
  assertEnvironment(
    { ...e, DB_USER: "aat_finance_runtime_acceptance_20261218" },
    "runtime",
  );
  assertIdentity(identity, e);
});
for (const [field, value] of [
  ["DB_HOST", "staging.invalid"],
  ["DB_PORT", "5433"],
  ["DB_NAME", "allied_autotech"],
  ["TEST_DB_NAME", "wrong_test"],
  ["DB_USER", "postgres-other"],
  ["DEPLOYMENT_ENV", "staging"],
  ["RUN_PROVENANCE_DATABASE_TESTS", "false"],
  ["RUN_DATABASE_TESTS", "false"],
])
  test("rejects unsafe environment: " + field, () => {
    assert.throws(() => assertEnvironment({ ...e, [field]: value }, "history"));
  });
for (const [field, value] of [
  ["host", "10.0.0.1"],
  ["port", 5433],
  ["database", "other_test"],
  ["role", "other"],
  ["read_only", "off"],
])
  test("rejects actual connection mismatch: " + field, () => {
    assert.throws(() => assertIdentity({ ...identity, [field]: value }, e));
  });
test("accepts all completed migrations with exact source byte checksums", () => {
  assert.deepEqual(verifyHistory(local, history()), {
    completedMigrations: 2,
    provenanceChecksum: migration.checksum,
    pendingMigrations: 0,
  });
});
test("rejects pending provenance migration", () =>
  assert.throws(
    () => verifyHistory(local, history().slice(0, 1)),
    /not successfully completed/,
  ));
test("rejects any other pending migration", () =>
  assert.throws(() => verifyHistory(local, history().slice(1)), /pending migrations/));
test("rejects checksum mismatch", () => {
  const rows = history();
  rows[1].checksum = "b".repeat(64);
  assert.throws(() => verifyHistory(local, rows), /checksum mismatch/);
});
test("rejects unresolved migration failure", () => {
  const rows = history();
  rows[0].finished_at = null;
  assert.throws(() => verifyHistory(local, rows), /Unresolved/);
});
test("rejects rolled-back provenance", () => {
  const rows = history();
  rows[1].rolled_back_at = new Date();
  assert.throws(() => verifyHistory(local, rows), /rolled-back/);
});
test("rejects duplicate completed migration", () => {
  const rows = history();
  rows.push(rows[1]);
  assert.throws(() => verifyHistory(local, rows), /Duplicate/);
});
test("verifies actual reviewed SQL manifest (9 indexes, 6 triggers, 3 functions)", () => {
  assert.deepEqual(verifyObjects(migration.sql, objects()), {
    requiredIndexes: 9,
    requiredTriggers: 6,
    requiredFunctions: 3,
  });
});
for (const [field, mutate] of [
  ["missing table", (d) => d.tables.pop()],
  ["missing index", (d) => d.indexes.pop()],
  [
    "invalid index",
    (d) => {
      d.indexes[0].valid = false;
    },
  ],
  [
    "wrong index columns",
    (d) => {
      d.indexes[0].columns = ["wrong"];
    },
  ],
  ["missing trigger", (d) => d.triggers.pop()],
  [
    "disabled trigger",
    (d) => {
      d.triggers[0].enabled = "D";
    },
  ],
  [
    "wrong trigger timing",
    (d) => {
      d.triggers[0].type = 25;
    },
  ],
  [
    "wrong transition column",
    (d) => {
      d.triggers.at(-1).columns = "";
    },
  ],
  [
    "wrong trigger function",
    (d) => {
      d.triggers[0].function_name = "wrong";
    },
  ],
  [
    "weakened function body",
    (d) => {
      d.functions[0].body = "BEGIN RETURN NEW; END;";
    },
  ],
  [
    "elevated trigger function",
    (d) => {
      d.functions[0].safe = false;
    },
  ],
])
  test("rejects catalog drift: " + field, () => {
    const data = objects();
    mutate(data);
    assert.throws(() => verifyObjects(migration.sql, data));
  });
test("accepts restricted runtime", () => verifyRuntime(restricted));
for (const key of [
  "elevated",
  "owns",
  "create_db",
  "create_schema",
  "truncate",
  "migration_access",
  "trigger_privilege",
])
  test("rejects runtime privilege: " + key, () =>
    assert.throws(() => verifyRuntime({ ...restricted, [key]: true })),
  );
test("rejects missing runtime DML", () =>
  assert.throws(() => verifyRuntime({ ...restricted, provenance_access: false })));
test("accepts an empty financial baseline", () =>
  verifyEmpty([{ table: "Payment", populated: false }]));
test("rejects unknown existing fixture", () =>
  assert.throws(
    () => verifyEmpty([{ table: "User", populated: true }]),
    /already contains/,
  ));
