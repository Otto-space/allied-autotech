import { prisma } from "../../config/database.js";

/** Redact bounded expired content. Pseudonymous deduplication tombstones remain to prevent replay. */
export async function purgeVehicleIntakePayloads(
  days: number,
  limit: number,
): Promise<number> {
  if (
    !Number.isInteger(days) ||
    days < 1 ||
    days > 3650 ||
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 500
  )
    throw new Error("Invalid vehicle intake retention settings");
  return prisma.$executeRaw`
    UPDATE "VehicleIntakeMessage" SET "encryptedPayload" = '{"redacted":true}'::jsonb, "purgedAt" = CURRENT_TIMESTAMP AT TIME ZONE 'UTC'
    WHERE "id" IN (
      SELECT "id" FROM "VehicleIntakeMessage"
      WHERE "purgedAt" IS NULL AND "receivedAt" <= (CURRENT_TIMESTAMP AT TIME ZONE 'UTC') - (${days} * INTERVAL '1 day')
      ORDER BY "receivedAt", "id" LIMIT ${limit} FOR UPDATE SKIP LOCKED
    )
  `;
}
