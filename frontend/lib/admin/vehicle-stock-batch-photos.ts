"use client";
import { SESSION_CHANGED } from "@/lib/api/client";
import { draftIdentity } from "@/lib/forms/drafts";
import { stageVehiclePhotos } from "@/lib/forms/vehicle-photo-handoff";
import { validateAssetFile } from "@/lib/api/vehicle-assets";
import { readVehicleBatch } from "./vehicle-stock-batch-checkpoint";

type Cache = {
  owner: string;
  batchId: string;
  files: Map<string, File[]>;
  expires: number;
};
let cache: Cache | undefined;
let timer: ReturnType<typeof setTimeout> | undefined;
let listening = false;
function clear() {
  if (timer !== undefined) clearTimeout(timer);
  timer = undefined;
  cache = undefined;
}
function current(owner: string, role: string, batchId: string, vehicleId: string) {
  if (draftIdentity() !== `${owner}:${role}`) throw Error("Vehicle account changed");
  const batch = readVehicleBatch(owner, role);
  if (!batch || batch === "unknown" || batch.id !== batchId)
    throw Error("Batch recovery changed");
  const entry = batch.entries.find((row) => row.vehicleId === vehicleId);
  if (!entry) throw Error("Vehicle is not confirmed in this batch");
  return entry;
}
/** Keep selected files in memory only after the matching record has been checkpointed. */
export function cacheBatchVehiclePhotos(
  owner: string,
  role: string,
  batchId: string,
  vehicleId: string,
  files: readonly File[],
) {
  const entry = current(owner, role, batchId, vehicleId);
  if (entry.photoCount !== files.length || files.length > 20)
    throw Error("Photo selection differs from reviewed plan");
  files.forEach((file) => validateAssetFile(file, "IMAGE"));
  if (!listening && typeof window !== "undefined") {
    window.addEventListener(SESSION_CHANGED, clear);
    listening = true;
  }
  if (
    cache &&
    (cache.owner !== `${owner}:${role}` ||
      cache.batchId !== batchId ||
      cache.expires <= Date.now())
  )
    clear();
  cache ??= { owner: `${owner}:${role}`, batchId, files: new Map(), expires: 0 };
  cache.files.set(vehicleId, [...files]);
  cache.expires = Date.now() + 30 * 60 * 1000;
  if (timer !== undefined) clearTimeout(timer);
  timer = setTimeout(clear, 30 * 60 * 1000);
}
/** Stage just this confirmed vehicle's files for its existing photo-review screen. */
export function handoffBatchVehiclePhotos(
  owner: string,
  role: string,
  batchId: string,
  vehicleId: string,
): boolean {
  current(owner, role, batchId, vehicleId);
  if (
    !cache ||
    cache.owner !== `${owner}:${role}` ||
    cache.batchId !== batchId ||
    cache.expires <= Date.now()
  ) {
    clear();
    return false;
  }
  const files = cache.files.get(vehicleId);
  if (!files || !files.length) return false;
  stageVehiclePhotos(`${owner}:${role}`, vehicleId, files);
  cache.files.delete(vehicleId);
  return true;
}
export function clearBatchVehiclePhotos() {
  clear();
}
