import { describe, expect, it, vi } from "vitest";
import type { Prisma } from "../../src/generated/prisma/client.js";
import { withStockCreationIdempotency } from "../../src/modules/vehicles/stock-creation-idempotency.js";
import { stockCreationHeadersSchema } from "../../src/modules/vehicles/vehicles.schemas.js";

function database() {
  let receipt: Record<string, unknown> | null = null;
  const lock = vi.fn(async () => 1);
  const transaction = {
    $executeRaw: lock,
    idempotencyRecord: {
      findUnique: vi.fn(async () => receipt),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        receipt = data;
        return data;
      }),
    },
  };
  return {
    transaction: transaction as unknown as Prisma.TransactionClient,
    lock,
    receipt: () => receipt,
  };
}
describe("stock creation retry receipts", () => {
  it("creates once, then reads the current authorized record and rejects a changed request", async () => {
    const db = database();
    const create = vi.fn(async () => ({ id: "vehicle-1", version: 0 }));
    const read = vi.fn(async () => ({ id: "vehicle-1", version: 2 }));
    const input = { stockNumber: "SYNTHETIC-1", branchId: "branch-1" };
    const run = (body = input) =>
      withStockCreationIdempotency(
        db.transaction,
        "actor-1",
        "synthetic-key-123456",
        body,
        create,
        read,
      );
    await expect(run()).resolves.toEqual({ id: "vehicle-1", version: 0 });
    await expect(run()).resolves.toEqual({ id: "vehicle-1", version: 2 });
    await expect(run({ ...input, stockNumber: "CHANGED" })).rejects.toMatchObject({
      statusCode: 409,
    });
    expect(create).toHaveBeenCalledOnce();
    expect(read).toHaveBeenCalledOnce();
    expect(db.lock).toHaveBeenCalledTimes(3);
    expect(db.receipt()?.responseBody).toEqual({ resourceId: "vehicle-1" });
  });
  it("does not create again when replay no longer has access", async () => {
    const db = database();
    const create = vi.fn(async () => ({ id: "vehicle-1" }));
    const read = vi.fn(async () => null);
    const run = () =>
      withStockCreationIdempotency(
        db.transaction,
        "actor-1",
        "synthetic-key-123456",
        {},
        create,
        read,
      );
    await run();
    await expect(run()).rejects.toMatchObject({ statusCode: 404 });
    expect(create).toHaveBeenCalledOnce();
  });
  it("keeps legacy calls working and validates bounded optional keys", async () => {
    const db = database();
    const create = vi.fn(async () => ({ id: "vehicle-1" }));
    await withStockCreationIdempotency(
      db.transaction,
      "actor-1",
      undefined,
      {},
      create,
      async () => null,
    );
    expect(db.lock).not.toHaveBeenCalled();
    expect(stockCreationHeadersSchema.safeParse({}).success).toBe(true);
    expect(
      stockCreationHeadersSchema.safeParse({ "idempotency-key": "short" }).success,
    ).toBe(false);
    expect(
      stockCreationHeadersSchema.safeParse({ "idempotency-key": "a".repeat(201) })
        .success,
    ).toBe(false);
    expect(
      stockCreationHeadersSchema.safeParse({ "idempotency-key": "a".repeat(16) }).success,
    ).toBe(true);
  });
  it("does not record a receipt when creation fails", async () => {
    const db = database();
    const failure = new Error("synthetic failure");
    const create = vi.fn(async (): Promise<{ id: string }> => {
      throw failure;
    });
    await expect(
      withStockCreationIdempotency(
        db.transaction,
        "actor-1",
        "synthetic-key-123456",
        {},
        create,
        async () => null,
      ),
    ).rejects.toBe(failure);
    expect(db.receipt()).toBeNull();
  });
});
