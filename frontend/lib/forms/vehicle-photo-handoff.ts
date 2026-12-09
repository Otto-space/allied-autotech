"use client";

import { SESSION_CHANGED } from "../api/client";
import { validateAssetFile } from "../api/vehicle-assets";
import { draftIdentity } from "./drafts";

type Handoff = {
  owner: string;
  vehicleId: string;
  expiresAt: number;
  files: File[];
};

let pending: Handoff | undefined;
let expiryTimer: ReturnType<typeof setTimeout> | undefined;
let listening = false;
const lifetimeMs = 10 * 60 * 1000;

function clear() {
  if (expiryTimer !== undefined) clearTimeout(expiryTimer);
  expiryTimer = undefined;
  pending = undefined;
}

/** Retain file handles in memory only, and only after the stock record is confirmed. */
export function stageVehiclePhotos(
  owner: string,
  vehicleId: string,
  files: readonly File[],
) {
  if (
    !owner ||
    owner !== draftIdentity() ||
    !vehicleId ||
    !files.length ||
    files.length > 20
  )
    throw new Error("The selected photos cannot be carried to this vehicle.");
  files.forEach((file) => validateAssetFile(file, "IMAGE"));
  if (!listening && typeof window !== "undefined") {
    window.addEventListener(SESSION_CHANGED, clear);
    listening = true;
  }
  clear();
  pending = { owner, vehicleId, expiresAt: Date.now() + lifetimeMs, files: [...files] };
  expiryTimer = setTimeout(clear, lifetimeMs);
}

/** One-use, account- and vehicle-bound handoff; a reload discards it. */
export function takeVehiclePhotos(owner: string, vehicleId: string): File[] {
  if (!pending) return [];
  if (pending.expiresAt <= Date.now() || pending.owner !== draftIdentity()) {
    clear();
    return [];
  }
  if (pending.owner !== owner || pending.vehicleId !== vehicleId) return [];
  const files = pending.files;
  clear();
  return files;
}

export function clearVehiclePhotos() {
  clear();
}
