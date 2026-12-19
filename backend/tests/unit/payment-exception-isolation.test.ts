import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  provisionPaymentExceptionWorkspace,
  provisionRefundInspectionWorkspace,
} from "../helpers/payment-exception-workspace.js";

beforeEach(() => {
  for (const [key, value] of Object.entries({
    NODE_ENV: "test",
    DEPLOYMENT_ENV: "local",
    RUN_DATABASE_TESTS: "true",
    RUN_PAYMENT_EXCEPTION_TESTS: "true",
    DB_HOST: "127.0.0.1",
    DB_PORT: "5432",
    DB_NAME: "aat_reconciliation_20261218_190000_abcdef12_test",
    TEST_DB_NAME: "aat_reconciliation_20261218_190000_abcdef12_test",
  }))
    vi.stubEnv(key, value);
});
afterEach(() => vi.unstubAllEnvs());
it("does not let exception opt-in authorize refund fixture writes", async () => {
  vi.stubEnv("RUN_REFUND_INSPECTION_TESTS", "false");
  await expect(provisionRefundInspectionWorkspace()).rejects.toThrow(
    "explicit isolated local",
  );
});
it("rejects a remote refund fixture before connecting", async () => {
  vi.stubEnv("RUN_REFUND_INSPECTION_TESTS", "true");
  vi.stubEnv("DB_HOST", "staging.example.test");
  await expect(provisionRefundInspectionWorkspace()).rejects.toThrow(
    "explicit isolated local",
  );
});
it.each([
  ["RUN_PAYMENT_EXCEPTION_TESTS", "false"],
  ["DEPLOYMENT_ENV", "production"],
  ["DB_HOST", "staging.example.test"],
  ["DB_PORT", "55480"],
  ["TEST_DB_NAME", "other_test"],
])("refuses unsafe exception fixture %s before connecting", async (key, value) => {
  vi.stubEnv(key, value);
  await expect(provisionPaymentExceptionWorkspace()).rejects.toThrow(
    "explicit isolated local",
  );
});
