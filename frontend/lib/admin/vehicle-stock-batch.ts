"use client";

import { apiRequest } from "@/lib/api/client";
import type { RequestBody } from "@/lib/api/contracts";
import { validateAssetFile } from "@/lib/api/vehicle-assets";
import { draftIdentity } from "@/lib/forms/drafts";
import {
  clearStockCreation,
  confirmStockCreation,
  markStockCreation,
  parseCreatedStock,
  readStockCreation,
} from "./vehicle-stock-creation";

type Body = RequestBody<"/staff/vehicles", "post"> & { stockNumber: string };
export type ReviewedBatchVehicle = { body: Body; photos: readonly File[] };
export type ConfirmedBatchVehicle = {
  index: number;
  vehicleId: string;
  stockNumber: string;
};
export type VehicleBatchResult = {
  confirmed: ConfirmedBatchVehicle[];
  stoppedAt?: number;
  reason?: "invalid" | "access" | "recovery" | "uncertain" | "checkpoint";
};

/**
 * Sequentially create an already-reviewed batch. The caller must durably record
 * each confirmed vehicle and its photo plan before this clears its recovery marker.
 * Never retry or move to the next item after an uncertain result.
 */
export async function createReviewedVehicleBatch(options: {
  owner: string;
  role: string;
  items: readonly ReviewedBatchVehicle[];
  signal: AbortSignal;
  checkAccess: (branchId: string, signal: AbortSignal) => Promise<void>;
  recordConfirmed: (
    item: ConfirmedBatchVehicle,
    photos: readonly File[],
  ) => Promise<void>;
}): Promise<VehicleBatchResult> {
  const { owner, role, signal, checkAccess, recordConfirmed } = options;
  if (
    options.items.length === 0 ||
    options.items.length > 30 ||
    options.items.some((item) => item.photos.length > 20)
  )
    return { confirmed: [], stoppedAt: 0, reason: "invalid" };
  let items: ReviewedBatchVehicle[];
  try {
    items = options.items.map((item) => ({
      body: structuredClone(item.body),
      photos: [...item.photos],
    }));
    for (const item of items)
      for (const photo of item.photos) validateAssetFile(photo, "IMAGE");
  } catch {
    return { confirmed: [], stoppedAt: 0, reason: "invalid" };
  }
  const confirmed: ConfirmedBatchVehicle[] = [];
  const identity = `${owner}:${role}`;
  const valid =
    items.length > 0 &&
    items.length <= 30 &&
    items.every(
      (item) =>
        typeof item.body.stockNumber === "string" &&
        typeof item.body.branchId === "string",
    ) &&
    new Set(items.map((item) => item.body.stockNumber.trim().toUpperCase())).size ===
      items.length &&
    items.every(
      (item) =>
        item.body.stockNumber.trim().length > 0 &&
        item.body.stockNumber === item.body.stockNumber.trim().toUpperCase() &&
        item.photos.length <= 20,
    );
  if (!valid) return { confirmed, stoppedAt: 0, reason: "invalid" };
  for (const [index, item] of items.entries()) {
    if (signal.aborted || draftIdentity() !== identity)
      return { confirmed, stoppedAt: index, reason: "access" };
    if (readStockCreation(owner, role) !== undefined)
      return { confirmed, stoppedAt: index, reason: "recovery" };
    try {
      await checkAccess(item.body.branchId, signal);
    } catch {
      return { confirmed, stoppedAt: index, reason: "access" };
    }
    if (signal.aborted || draftIdentity() !== identity)
      return { confirmed, stoppedAt: index, reason: "access" };
    let pending;
    try {
      pending = markStockCreation(owner, role, item.body.stockNumber, item.body.branchId);
    } catch {
      return { confirmed, stoppedAt: index, reason: "recovery" };
    }
    let vehicleId: string;
    try {
      const response = await apiRequest("/staff/vehicles", {
        method: "POST",
        csrf: true,
        idempotencyKey: pending.token,
        body: item.body,
        signal,
      });
      const saved = parseCreatedStock(response.data, item.body, role);
      if (signal.aborted || draftIdentity() !== identity)
        return { confirmed, stoppedAt: index, reason: "uncertain" };
      confirmStockCreation(owner, role, pending, saved.id);
      vehicleId = saved.id;
    } catch {
      return { confirmed, stoppedAt: index, reason: "uncertain" };
    }
    const result = { index, vehicleId, stockNumber: item.body.stockNumber };
    try {
      await recordConfirmed(result, item.photos);
      if (signal.aborted || draftIdentity() !== identity)
        return { confirmed, stoppedAt: index, reason: "checkpoint" };
      clearStockCreation(owner, role, pending.token);
    } catch {
      return { confirmed, stoppedAt: index, reason: "checkpoint" };
    }
    confirmed.push(result);
  }
  return { confirmed };
}
