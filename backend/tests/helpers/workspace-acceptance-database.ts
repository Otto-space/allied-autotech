import { createHash } from "node:crypto";
import { isIP } from "node:net";

export interface WorkspaceAcceptanceDatabaseIdentity {
  database: string;
  host: string;
  port: number;
  role: string;
  harness_token_hash: string;
  is_superuser: boolean;
  can_create_database: boolean;
  can_create_role: boolean;
  can_replicate: boolean;
  can_bypass_rls: boolean;
  owns_database_or_is_member: boolean;
  can_create_database_objects: boolean;
  can_create_schema: boolean;
  owns_tables: boolean;
  can_truncate: boolean;
}

/** Fail-closed identity and least-privilege guard for provisioned acceptance tests. */
export function assertWorkspaceAcceptanceDatabase(
  actual: WorkspaceAcceptanceDatabaseIdentity | undefined,
  environment: NodeJS.ProcessEnv = process.env,
): void {
  const expectedDatabase = environment["WORKSPACE_ACCEPTANCE_EXPECTED_DATABASE"];
  const expectedHost = environment["WORKSPACE_ACCEPTANCE_EXPECTED_HOST"];
  const expectedPort = environment["WORKSPACE_ACCEPTANCE_EXPECTED_PORT"];
  const expectedRole = environment["WORKSPACE_ACCEPTANCE_EXPECTED_RUNTIME_ROLE"];
  const harnessToken = environment["WORKSPACE_ACCEPTANCE_HARNESS_TOKEN"];
  const expectedTokenHash = harnessToken
    ? createHash("sha256").update(harnessToken).digest("hex")
    : "";

  if (
    environment["NODE_ENV"] !== "test" ||
    environment["DEPLOYMENT_ENV"] !== "local" ||
    environment["RUN_DATABASE_TESTS"] !== "true" ||
    environment["RUN_PROVISIONED_WORKSPACE_TESTS"] !== "true" ||
    environment["DB_HOST"] !== "127.0.0.1" ||
    environment["DB_PORT"] !== "5432" ||
    environment["DB_NAME"] !== environment["TEST_DB_NAME"] ||
    isIP(expectedHost ?? "") === 0 ||
    expectedPort !== "5432" ||
    expectedDatabase !== environment["DB_NAME"] ||
    !/^aat_workjobs_[0-9]{8}_[0-9]{6}_[a-f0-9]{8}_test$/.test(expectedDatabase ?? "") ||
    !/^aat_wj_runtime_[a-f0-9]{8}$/.test(expectedRole ?? "") ||
    !/^[a-f0-9]{64}$/.test(harnessToken ?? "") ||
    !actual ||
    actual.database !== expectedDatabase ||
    actual.host !== expectedHost ||
    actual.port !== Number(expectedPort) ||
    actual.role !== expectedRole ||
    actual.harness_token_hash !== expectedTokenHash
  ) {
    throw new Error(
      "Workspace acceptance requires the exact harness-generated PostgreSQL server identity through the loopback connection endpoint.",
    );
  }

  if (
    actual.is_superuser ||
    actual.can_create_database ||
    actual.can_create_role ||
    actual.can_replicate ||
    actual.can_bypass_rls ||
    actual.owns_database_or_is_member ||
    actual.can_create_database_objects ||
    actual.can_create_schema ||
    actual.owns_tables ||
    actual.can_truncate
  ) {
    throw new Error(
      "Workspace acceptance runtime role has elevated, ownership, schema-creation or TRUNCATE privileges.",
    );
  }
}
