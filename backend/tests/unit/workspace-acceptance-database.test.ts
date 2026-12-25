import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  assertWorkspaceAcceptanceDatabase,
  type WorkspaceAcceptanceDatabaseIdentity,
} from "../helpers/workspace-acceptance-database.js";

const database = "aat_workjobs_20261224_170120_5c8bff2a_test";
const runtimeRole = "aat_wj_runtime_5c8bff2a";
const harnessToken = "a".repeat(64);
const environment: NodeJS.ProcessEnv = {
  NODE_ENV: "test",
  DEPLOYMENT_ENV: "local",
  RUN_DATABASE_TESTS: "true",
  RUN_PROVISIONED_WORKSPACE_TESTS: "true",
  DB_HOST: "127.0.0.1",
  DB_PORT: "5432",
  DB_NAME: database,
  TEST_DB_NAME: database,
  WORKSPACE_ACCEPTANCE_EXPECTED_DATABASE: database,
  WORKSPACE_ACCEPTANCE_EXPECTED_HOST: "127.0.0.1",
  WORKSPACE_ACCEPTANCE_EXPECTED_PORT: "5432",
  WORKSPACE_ACCEPTANCE_EXPECTED_RUNTIME_ROLE: runtimeRole,
  WORKSPACE_ACCEPTANCE_HARNESS_TOKEN: harnessToken,
};

const identity: WorkspaceAcceptanceDatabaseIdentity = {
  database,
  host: "127.0.0.1",
  port: 5432,
  role: runtimeRole,
  harness_token_hash: createHash("sha256").update(harnessToken).digest("hex"),
  is_superuser: false,
  can_create_database: false,
  can_create_role: false,
  can_replicate: false,
  can_bypass_rls: false,
  owns_database_or_is_member: false,
  can_create_database_objects: false,
  can_create_schema: false,
  owns_tables: false,
  can_truncate: false,
};

describe("workspace acceptance database identity guard", () => {
  it("accepts only the generated loopback test database and restricted runtime role", () => {
    expect(() => assertWorkspaceAcceptanceDatabase(identity, environment)).not.toThrow();
  });

  it("accepts the exact Docker server address through a loopback connection", () => {
    expect(() =>
      assertWorkspaceAcceptanceDatabase(
        { ...identity, host: "172.18.0.2" },
        {
          ...environment,
          WORKSPACE_ACCEPTANCE_EXPECTED_HOST: "172.18.0.2",
        },
      ),
    ).not.toThrow();
  });

  it("rejects a different Docker server address", () => {
    expect(() =>
      assertWorkspaceAcceptanceDatabase(
        { ...identity, host: "172.18.0.3" },
        {
          ...environment,
          WORKSPACE_ACCEPTANCE_EXPECTED_HOST: "172.18.0.2",
        },
      ),
    ).toThrow();
  });

  it("rejects a non-loopback client endpoint even when the server matches", () => {
    expect(() =>
      assertWorkspaceAcceptanceDatabase(
        { ...identity, host: "172.18.0.2" },
        {
          ...environment,
          DB_HOST: "172.18.0.2",
          WORKSPACE_ACCEPTANCE_EXPECTED_HOST: "172.18.0.2",
        },
      ),
    ).toThrow();
  });

  it("rejects a missing expected server address", () => {
    expect(() =>
      assertWorkspaceAcceptanceDatabase(identity, {
        ...environment,
        WORKSPACE_ACCEPTANCE_EXPECTED_HOST: undefined,
      }),
    ).toThrow();
  });

  it("rejects a malformed expected server address", () => {
    expect(() =>
      assertWorkspaceAcceptanceDatabase(
        { ...identity, host: "invalid-host" },
        {
          ...environment,
          WORKSPACE_ACCEPTANCE_EXPECTED_HOST: "invalid-host",
        },
      ),
    ).toThrow();
  });

  it("rejects an incorrect harness token on a Docker server", () => {
    expect(() =>
      assertWorkspaceAcceptanceDatabase(
        {
          ...identity,
          host: "172.18.0.2",
          harness_token_hash: "0".repeat(64),
        },
        {
          ...environment,
          WORKSPACE_ACCEPTANCE_EXPECTED_HOST: "172.18.0.2",
        },
      ),
    ).toThrow();
  });

  it.each([
    "is_superuser",
    "can_create_database",
    "can_create_role",
    "can_replicate",
    "can_bypass_rls",
    "owns_database_or_is_member",
    "can_create_database_objects",
    "can_create_schema",
    "owns_tables",
    "can_truncate",
  ] as const)("rejects a runtime role with %s", (privilege) => {
    expect(() =>
      assertWorkspaceAcceptanceDatabase({ ...identity, [privilege]: true }, environment),
    ).toThrow();
  });

  it.each([
    { ...environment, DB_HOST: "localhost" },
    { ...environment, DB_PORT: "5433" },
    { ...environment, DB_NAME: "production" },
    { ...environment, TEST_DB_NAME: "different_test" },
    { ...environment, DEPLOYMENT_ENV: "production" },
    { ...environment, RUN_PROVISIONED_WORKSPACE_TESTS: "false" },
    { ...environment, WORKSPACE_ACCEPTANCE_EXPECTED_RUNTIME_ROLE: "postgres" },
  ])("rejects a mismatched or non-test target", (candidate) => {
    expect(() => assertWorkspaceAcceptanceDatabase(identity, candidate)).toThrow();
  });

  it("rejects an actual PostgreSQL identity that differs from the harness expectation", () => {
    expect(() =>
      assertWorkspaceAcceptanceDatabase(
        { ...identity, database: "another_test_database" },
        environment,
      ),
    ).toThrow();
  });
});
