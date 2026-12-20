import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { provisionWorkforceFinanceFixture } from "../helpers/workforce-finance-fixture.js";
beforeEach(() => {
  for (const [key, value] of Object.entries({
    NODE_ENV: "test",
    DEPLOYMENT_ENV: "local",
    RUN_DATABASE_TESTS: "true",
    RUN_WORKFORCE_FINANCE_TESTS: "true",
    DB_HOST: "127.0.0.1",
    DB_PORT: "5432",
    DB_NAME: "aat_reconciliation_20261218_190000_abcdef12_test",
    TEST_DB_NAME: "aat_reconciliation_20261218_190000_abcdef12_test",
  }))
    vi.stubEnv(key, value);
});
afterEach(() => vi.unstubAllEnvs());
it.each([
  ["RUN_WORKFORCE_FINANCE_TESTS", "false"],
  ["DB_HOST", "staging.example.test"],
  ["DB_PORT", "55480"],
  ["DEPLOYMENT_ENV", "production"],
  ["TEST_DB_NAME", "other_test"],
])("blocks unsafe workforce fixture %s", async (key, value) => {
  vi.stubEnv(key, value);
  await expect(provisionWorkforceFinanceFixture()).rejects.toThrow(
    "explicit isolated local",
  );
});
