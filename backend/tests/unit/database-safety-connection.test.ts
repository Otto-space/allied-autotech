import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { connectDatabaseSafetyFixture } from "../helpers/database-safety-connection.js";

beforeEach(() => {
  for (const [key, value] of Object.entries({
    NODE_ENV: "test",
    DEPLOYMENT_ENV: "local",
    RUN_DATABASE_TESTS: "true",
    RUN_DATABASE_SAFETY_TESTS: "true",
    DB_HOST: "127.0.0.1",
    DB_PORT: "5432",
    DB_NAME: "aat_reconciliation_20261218_170000_abcdef12_test",
    TEST_DB_NAME: "aat_reconciliation_20261218_170000_abcdef12_test",
    DB_USER: "restricted_runtime",
    TEST_DB_SAFETY_USER: "local_provisioner",
    TEST_DB_SAFETY_PASSWORD: "synthetic-not-a-real-password",
  }))
    vi.stubEnv(key, value);
});
afterEach(() => vi.unstubAllEnvs());

describe("privileged safety fixture isolation", () => {
  it.each([
    ["DEPLOYMENT_ENV", "staging"],
    ["NODE_ENV", "production"],
    ["RUN_DATABASE_SAFETY_TESTS", "false"],
    ["DB_HOST", "staging.example.test"],
    ["DB_PORT", "5433"],
    ["DB_NAME", "application"],
    ["TEST_DB_SAFETY_USER", "restricted_runtime"],
    ["TEST_DB_SAFETY_PASSWORD", ""],
  ])("refuses unsafe %s before connecting", async (key, value) => {
    vi.stubEnv(key, value);
    await expect(connectDatabaseSafetyFixture()).rejects.toThrow("separate credentials");
  });
});
