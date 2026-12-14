import { describe, expect, it } from "vitest";
import {
  jobDeliveryDiagnostic,
  notificationDeliverySuppressionReasons,
  supportDeliverySuppressionReasons,
} from "../../src/modules/audit/job-delivery-diagnostic.js";
import { operationalJobQuerySchema } from "../../src/modules/audit/audit.schemas.js";

const supportRow = {
  eventType: "support.customer-email.requested",
  aggregateType: "SupportCustomerEmail",
  status: "DEAD_LETTER",
  lastError: "CONSENT_WITHDRAWN",
};
const notificationRow = {
  eventType: "notification.delivery.requested",
  aggregateType: "Notification",
  status: "DEAD_LETTER",
  lastError: "CHANNEL_DISABLED",
};

describe("safe delivery diagnostic", () => {
  it("requires an explicit bounded opt-in without changing legacy requests", () => {
    expect(operationalJobQuerySchema.parse({})).toEqual({});
    expect(operationalJobQuerySchema.parse({ diagnostics: "safe_delivery" })).toEqual({
      diagnostics: "safe_delivery",
    });
    for (const query of [
      { diagnostics: "raw" },
      { diagnostics: ["safe_delivery"] },
      { diagnostics: "safe_delivery", payload: true },
    ]) {
      expect(operationalJobQuerySchema.safeParse(query).success).toBe(false);
    }
  });

  it.each(supportDeliverySuppressionReasons)(
    "returns only the recorded support-email %s reason",
    (lastError) => {
      expect(jobDeliveryDiagnostic({ ...supportRow, lastError })).toBe(lastError);
    },
  );

  it.each(notificationDeliverySuppressionReasons)(
    "returns only the recorded notification %s reason",
    (lastError) => {
      expect(jobDeliveryDiagnostic({ ...notificationRow, lastError })).toBe(lastError);
    },
  );

  it.each([
    null,
    "",
    "secret recipient@example.invalid",
    "CONSENT_WITHDRAWN\\nprivate",
    "RETRY_EXHAUSTED",
  ])("does not expose unknown diagnostics %s", (lastError) => {
    expect(jobDeliveryDiagnostic({ ...supportRow, lastError })).toBeNull();
    expect(jobDeliveryDiagnostic({ ...notificationRow, lastError })).toBeNull();
  });

  it.each([
    { eventType: "notification.delivery.requested" },
    { aggregateType: "Other" },
    { status: "PUBLISHED" },
    { status: "PENDING" },
  ])("does not classify an unrelated support lifecycle %j", (change) => {
    expect(jobDeliveryDiagnostic({ ...supportRow, ...change })).toBeNull();
  });

  it.each([
    { eventType: "support.customer-email.requested" },
    { aggregateType: "NOTIFICATION" },
    { status: "PUBLISHED" },
    { status: "PENDING" },
  ])("does not classify an unrelated notification lifecycle %j", (change) => {
    expect(jobDeliveryDiagnostic({ ...notificationRow, ...change })).toBeNull();
  });
});
