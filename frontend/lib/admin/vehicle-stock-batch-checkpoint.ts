"use client";

import { z } from "zod";
import { draftIdentity } from "@/lib/forms/drafts";
import { readStockCreation } from "./vehicle-stock-creation";
import type { ConfirmedBatchVehicle, ReviewedBatchVehicle } from "./vehicle-stock-batch";

const prefix = "aat:stock-batch:v1:";
const entrySchema = z
  .object({
    stockNumber: z.string().min(1).max(40),
    branchId: z.uuid(),
    photoCount: z.number().int().min(0).max(20),
    vehicleId: z.uuid().nullable(),
  })
  .strict();
const batchSchema = z
  .object({ id: z.uuid(), entries: z.array(entrySchema).min(1).max(30) })
  .strict()
  .superRefine((batch, context) => {
    const stocks = new Set<string>(),
      ids = new Set<string>();
    let waiting = false;
    for (const row of batch.entries) {
      if (
        row.stockNumber !== row.stockNumber.trim().toUpperCase() ||
        stocks.has(row.stockNumber)
      )
        context.addIssue({ code: "custom", message: "Invalid stock list" });
      stocks.add(row.stockNumber);
      if (row.vehicleId === null) waiting = true;
      else {
        if (waiting || ids.has(row.vehicleId))
          context.addIssue({ code: "custom", message: "Invalid confirmation order" });
        ids.add(row.vehicleId);
      }
    }
  });
export type VehicleBatchCheckpoint = z.infer<typeof batchSchema>;
export const vehicleBatchStorageOwnerPrefix = (owner: string) => `${prefix}${owner}:`;
export const vehicleBatchStorageKey = (owner: string, role: string) =>
  `${vehicleBatchStorageOwnerPrefix(owner)}${role}`;
function assertOwner(owner: string, role: string) {
  if (
    draftIdentity() !== `${owner}:${role}` ||
    !["STAFF", "ADMIN", "SUPER_ADMIN"].includes(role)
  )
    throw Error("Vehicle account changed");
}
function persist(key: string, value: VehicleBatchCheckpoint) {
  const raw = JSON.stringify(batchSchema.parse(value));
  localStorage.setItem(key, raw);
  if (localStorage.getItem(key) !== raw)
    throw Error("Batch recovery storage unavailable");
}
/** Recovery persists on this browser; photo files and source text are never persisted. */
export function readVehicleBatch(
  owner: string,
  role: string,
): VehicleBatchCheckpoint | "unknown" | undefined {
  assertOwner(owner, role);
  try {
    const key = vehicleBatchStorageKey(owner, role);
    const ownerPrefix = vehicleBatchStorageOwnerPrefix(owner);
    for (const storage of [localStorage, sessionStorage]) {
      if (
        Object.keys(storage).some(
          (candidate) => candidate.startsWith(ownerPrefix) && candidate !== key,
        )
      )
        return "unknown";
    }
    let raw = localStorage.getItem(key);
    const legacy = sessionStorage.getItem(key);
    if (legacy !== null) {
      if (raw !== null && raw !== legacy) return "unknown";
      if (raw === null) {
        localStorage.setItem(key, legacy);
        if (localStorage.getItem(key) !== legacy) return "unknown";
        raw = legacy;
      }
      sessionStorage.removeItem(key);
      if (sessionStorage.getItem(key) !== null) return "unknown";
    }
    if (raw === null) return;
    if (raw.length > 10000) return "unknown";
    return batchSchema.parse(JSON.parse(raw));
  } catch {
    return "unknown";
  }
}
export function startVehicleBatch(
  owner: string,
  role: string,
  items: readonly ReviewedBatchVehicle[],
): VehicleBatchCheckpoint {
  assertOwner(owner, role);
  if (
    readVehicleBatch(owner, role) !== undefined ||
    readStockCreation(owner, role) !== undefined
  )
    throw Error("Existing vehicle recovery needs review");
  const checkpoint = batchSchema.parse({
    id: crypto.randomUUID(),
    entries: items.map((item) => ({
      stockNumber: item.body.stockNumber,
      branchId: item.body.branchId,
      photoCount: item.photos.length,
      vehicleId: null,
    })),
  });
  persist(vehicleBatchStorageKey(owner, role), checkpoint);
  return checkpoint;
}
export async function checkpointVehicleBatch(
  owner: string,
  role: string,
  batchId: string,
  result: ConfirmedBatchVehicle,
  photos: readonly File[],
): Promise<void> {
  assertOwner(owner, role);
  const batch = readVehicleBatch(owner, role);
  const recovery = readStockCreation(owner, role);
  if (
    !batch ||
    batch === "unknown" ||
    batch.id !== batchId ||
    typeof recovery !== "object" ||
    recovery.kind !== "confirmed" ||
    recovery.vehicleId !== result.vehicleId
  )
    throw Error("Vehicle batch recovery changed");
  const entry = batch.entries[result.index];
  if (
    !entry ||
    entry.stockNumber !== result.stockNumber ||
    entry.photoCount !== photos.length ||
    batch.entries.slice(0, result.index).some((row) => row.vehicleId === null) ||
    (entry.vehicleId !== null && entry.vehicleId !== result.vehicleId)
  )
    throw Error("Vehicle batch checkpoint differs from reviewed plan");
  entry.vehicleId = result.vehicleId;
  persist(vehicleBatchStorageKey(owner, role), batch);
}
/** Clear only after the operator has explicitly reconciled every pending record and photo. */
export function clearVehicleBatch(
  owner: string,
  role: string,
  batchId: string | null,
  acknowledged: boolean,
) {
  assertOwner(owner, role);
  if (!acknowledged || readStockCreation(owner, role) !== undefined)
    throw Error("Resolve pending vehicle recovery first");
  const batch = readVehicleBatch(owner, role);
  if (
    !batch ||
    (batch !== "unknown" && batch.id !== batchId) ||
    (batch === "unknown" && batchId !== null)
  )
    throw Error("Vehicle batch recovery changed");
  const key = vehicleBatchStorageKey(owner, role);
  const ownerPrefix = vehicleBatchStorageOwnerPrefix(owner);
  for (const storage of [localStorage, sessionStorage]) {
    const keys =
      batch === "unknown"
        ? Object.keys(storage).filter((candidate) => candidate.startsWith(ownerPrefix))
        : [key];
    for (const candidate of keys) {
      storage.removeItem(candidate);
      if (storage.getItem(candidate) !== null)
        throw Error("Batch recovery storage unavailable");
    }
  }
}
/** Remove private identifiers on a session change, but retain an unresolved lock. */
export function redactVehicleBatches() {
  if (typeof window === "undefined") return;
  for (const name of ["localStorage", "sessionStorage"] as const) {
    try {
      const storage = window[name];
      for (const key of Object.keys(storage))
        if (key.startsWith(prefix)) storage.setItem(key, "pending");
    } catch {
      /* Preserve unresolved recovery if possible. */
    }
  }
}
