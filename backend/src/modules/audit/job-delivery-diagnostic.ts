// Only explicitly allowlisted delivery outcomes may leave private queue records.
// Raw provider errors, recipient data and encrypted payloads are never exposed.
export const supportDeliverySuppressionReasons = [
  "CHANNEL_DISABLED",
  "CONSENT_WITHDRAWN",
  "NO_RECIPIENT",
  "SUPPORT_REPLY_ADDRESS_MISSING",
] as const;

export const notificationDeliverySuppressionReasons = [
  "CHANNEL_DISABLED",
  "CONSENT_WITHDRAWN",
  "STALE_BOOKING_REMINDER",
  "STAGING_RECIPIENT_NOT_ALLOWLISTED",
  "NOTIFICATION_DELIVERY_REJECTED",
  "MARKETING_DISABLED",
] as const;

export const deliverySuppressionReasons = [
  "CHANNEL_DISABLED",
  "CONSENT_WITHDRAWN",
  "NO_RECIPIENT",
  "SUPPORT_REPLY_ADDRESS_MISSING",
  "STALE_BOOKING_REMINDER",
  "STAGING_RECIPIENT_NOT_ALLOWLISTED",
  "NOTIFICATION_DELIVERY_REJECTED",
  "MARKETING_DISABLED",
] as const;

export function jobDeliveryDiagnostic(row: {
  eventType: string;
  aggregateType: string;
  status: string;
  lastError: string | null;
}) {
  if (!["FAILED", "DEAD_LETTER"].includes(row.status)) return null;

  if (
    row.eventType === "support.customer-email.requested" &&
    row.aggregateType === "SupportCustomerEmail"
  )
    return (
      supportDeliverySuppressionReasons.find((reason) => reason === row.lastError) ?? null
    );

  if (
    row.eventType === "notification.delivery.requested" &&
    row.aggregateType === "Notification"
  )
    return (
      notificationDeliverySuppressionReasons.find((reason) => reason === row.lastError) ??
      null
    );

  return null;
}

// Keep support-email suppression inside the atomic update predicate. Notification
// retries intentionally re-evaluate runtime channel and consent checks in the worker.
export const unsuppressedJobPredicate = {
  OR: [
    { lastError: null },
    {
      NOT: {
        eventType: "support.customer-email.requested",
        aggregateType: "SupportCustomerEmail",
        lastError: { in: [...supportDeliverySuppressionReasons] },
      },
    },
  ],
};
