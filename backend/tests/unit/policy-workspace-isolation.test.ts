import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { provisionPolicyWorkspace } from "../helpers/policy-workspace.js";

beforeEach(() => {
  for (const [key, value] of Object.entries({
    NODE_ENV: "test",
    DEPLOYMENT_ENV: "local",
    RUN_DATABASE_TESTS: "true",
    RUN_POLICY_WORKSPACE_TESTS: "true",
    DB_HOST: "127.0.0.1",
    DB_PORT: "5432",
    DB_NAME: "aat_reconciliation_20261218_180000_abcdef12_test",
    TEST_DB_NAME: "aat_reconciliation_20261218_180000_abcdef12_test",
  }))
    vi.stubEnv(key, value);
});
afterEach(() => vi.unstubAllEnvs());
it.each([
  ["RUN_POLICY_WORKSPACE_TESTS", "false"],
  ["DEPLOYMENT_ENV", "staging"],
  ["DB_HOST", "staging.example.test"],
  ["DB_PORT", "55480"],
  ["TEST_DB_NAME", "other_test"],
])("refuses unsafe policy fixture %s before database access", async (key, value) => {
  vi.stubEnv(key, value);
  await expect(provisionPolicyWorkspace()).rejects.toThrow("explicit isolated local");
});
