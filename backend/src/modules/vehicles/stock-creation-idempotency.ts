import { createHash } from "node:crypto";
import type { Prisma } from "../../generated/prisma/client.js";
import { AppError } from "../../common/errors/app-error.js";
import { errorCodes } from "../../common/errors/error-codes.js";
import { hashToken } from "../../common/security/session-tokens.js";
import { vehicleNotFound } from "./vehicles.errors.js";

/** Lock, domain write, audit and receipt must share the caller's transaction. */
export async function withStockCreationIdempotency<T extends { id: string }>(
  transaction: Prisma.TransactionClient,
  userId: string,
  key: string | undefined,
  input: unknown,
  create: () => Promise<T>,
  readAuthorized: (id: string) => Promise<T | null>,
): Promise<T> {
  if (key === undefined) return create();
  const scope = `vehicle-stock-create:${userId}`;
  const keyHash = hashToken("vehicle-stock-creation-idempotency", key);
  const requestHash = createHash("sha256").update(JSON.stringify(input)).digest("hex");
  await transaction.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`${scope}:${keyHash}`}, 0))`;
  const prior = await transaction.idempotencyRecord.findUnique({
    where: { scope_keyHash: { scope, keyHash } },
  });
  if (prior !== null) {
    if (
      prior.userId !== userId ||
      prior.requestHash !== requestHash ||
      prior.status !== "COMPLETED"
    )
      throw new AppError({
        statusCode: 409,
        code: errorCodes.idempotencyConflict,
        message: "The idempotency key conflicts with another request",
      });
    const body = prior.responseBody;
    const id =
      body !== null && typeof body === "object" && !Array.isArray(body)
        ? body["resourceId"]
        : undefined;
    const record = typeof id === "string" ? await readAuthorized(id) : null;
    if (record === null) throw vehicleNotFound();
    return record;
  }
  const record = await create();
  await transaction.idempotencyRecord.create({
    data: {
      userId,
      scope,
      keyHash,
      requestHash,
      status: "COMPLETED",
      responseStatus: 201,
      responseBody: { resourceId: record.id },
      completedAt: new Date(),
      expiresAt: new Date(Date.now() + 86_400_000),
    },
  });
  return record;
}
