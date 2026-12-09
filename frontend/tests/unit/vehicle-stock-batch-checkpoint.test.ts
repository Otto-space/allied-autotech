// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setDraftIdentity } from "@/lib/forms/drafts";
import {
  clearStockCreation,
  confirmStockCreation,
  markStockCreation,
} from "@/lib/admin/vehicle-stock-creation";
import {
  checkpointVehicleBatch,
  clearVehicleBatch,
  readVehicleBatch,
  redactVehicleBatches,
  startVehicleBatch,
  vehicleBatchStorageKey,
} from "@/lib/admin/vehicle-stock-batch-checkpoint";
import type { ReviewedBatchVehicle } from "@/lib/admin/vehicle-stock-batch";
import { bookingId } from "../fixtures/work-vehicle-stock";
const owner = bookingId(302),
  branch = bookingId(101),
  role = "ADMIN";
function item(stockNumber: string, photos: File[] = []): ReviewedBatchVehicle {
  return {
    body: { branchId: branch, stockNumber } as ReviewedBatchVehicle["body"],
    photos,
  };
}
beforeEach(() => {
  sessionStorage.clear();
  localStorage.clear();
  setDraftIdentity(`${owner}:${role}`);
});
afterEach(() => {
  setDraftIdentity(null);
});
describe("vehicle batch recovery checkpoint", () => {
  it("stores only bounded record references and requires a matching confirmed creation", async () => {
    const photo = new File(["private photo content"], "private-file.jpg", {
      type: "image/jpeg",
    });
    const batch = startVehicleBatch(owner, role, [item("A", [photo]), item("B")]);
    const raw = localStorage.getItem(vehicleBatchStorageKey(owner, role))!;
    expect(raw).not.toContain("private-file");
    expect(raw).not.toContain("private photo");
    const result = { index: 0, vehicleId: bookingId(9000), stockNumber: "A" };
    await expect(
      checkpointVehicleBatch(owner, role, batch.id, result, [photo]),
    ).rejects.toThrow();
    const pending = markStockCreation(owner, role, "A", branch);
    confirmStockCreation(owner, role, pending, result.vehicleId);
    await expect(
      checkpointVehicleBatch(owner, role, batch.id, result, []),
    ).rejects.toThrow();
    await checkpointVehicleBatch(owner, role, batch.id, result, [photo]);
    expect(readVehicleBatch(owner, role)).toMatchObject({
      entries: [{ vehicleId: result.vehicleId, photoCount: 1 }, { vehicleId: null }],
    });
    clearStockCreation(owner, role, pending.token);
    expect(() => startVehicleBatch(owner, role, [item("C")])).toThrow();
  });
  it("refuses an out-of-order or different confirmation", async () => {
    const batch = startVehicleBatch(owner, role, [item("A"), item("B")]);
    const pending = markStockCreation(owner, role, "B", branch);
    confirmStockCreation(owner, role, pending, bookingId(9001));
    await expect(
      checkpointVehicleBatch(
        owner,
        role,
        batch.id,
        { index: 1, vehicleId: bookingId(9001), stockNumber: "B" },
        [],
      ),
    ).rejects.toThrow();
    expect(readVehicleBatch(owner, role)).toMatchObject({
      entries: [{ vehicleId: null }, { vehicleId: null }],
    });
  });
  it("fails closed on duplicate, corrupted or redacted progress and account changes", () => {
    expect(() => startVehicleBatch(owner, role, [item("A"), item("A")])).toThrow();
    startVehicleBatch(owner, role, [item("A")]);
    redactVehicleBatches();
    expect(readVehicleBatch(owner, role)).toBe("unknown");
    expect(() => startVehicleBatch(owner, role, [item("B")])).toThrow();
    setDraftIdentity(`${bookingId(999)}:${role}`);
    expect(() => readVehicleBatch(owner, role)).toThrow();
  });
  it("clears progress only after explicit reconciliation and no unresolved creation", () => {
    const batch = startVehicleBatch(owner, role, [item("A")]);
    expect(() => clearVehicleBatch(owner, role, batch.id, false)).toThrow();
    const pending = markStockCreation(owner, role, "A", branch);
    expect(() => clearVehicleBatch(owner, role, batch.id, true)).toThrow();
    clearStockCreation(owner, role, pending.token);
    expect(() => clearVehicleBatch(owner, role, bookingId(999), true)).toThrow();
    clearVehicleBatch(owner, role, batch.id, true);
    expect(readVehicleBatch(owner, role)).toBeUndefined();
  });
  it("migrates a legacy tab checkpoint without losing it or allowing conflicting copies", () => {
    const batch = startVehicleBatch(owner, role, [item("A")]);
    const key = vehicleBatchStorageKey(owner, role);
    const original = localStorage.getItem(key)!;
    localStorage.removeItem(key);
    sessionStorage.setItem(key, original);
    expect(readVehicleBatch(owner, role)).toEqual(batch);
    expect(localStorage.getItem(key)).toBe(original);
    expect(sessionStorage.getItem(key)).toBeNull();
    sessionStorage.setItem(key, original);
    expect(readVehicleBatch(owner, role)).toEqual(batch);
    expect(sessionStorage.getItem(key)).toBeNull();
    sessionStorage.setItem(key, "different");
    expect(readVehicleBatch(owner, role)).toBe("unknown");
  });
  it("still redacts legacy session progress when persistent storage is blocked", () => {
    const key = vehicleBatchStorageKey(owner, role);
    sessionStorage.setItem(key, "private legacy content");
    const denied = vi.spyOn(window, "localStorage", "get").mockImplementation(() => {
      throw new DOMException("blocked", "SecurityError");
    });
    try {
      expect(() => redactVehicleBatches()).not.toThrow();
      expect(sessionStorage.getItem(key)).toBe("pending");
    } finally {
      denied.mockRestore();
    }
  });
  it("blocks the same account after a role change without exposing the earlier role's details", () => {
    startVehicleBatch(owner, "ADMIN", [item("PRIVATE-STOCK")]);
    const otherOwner = bookingId(999);
    setDraftIdentity(`${otherOwner}:ADMIN`);
    startVehicleBatch(otherOwner, "ADMIN", [item("OTHER-ACCOUNT")]);
    const otherKey = vehicleBatchStorageKey(otherOwner, "ADMIN");
    const otherRaw = localStorage.getItem(otherKey);
    setDraftIdentity(`${owner}:STAFF`);
    expect(readVehicleBatch(owner, "STAFF")).toBe("unknown");
    expect(() => startVehicleBatch(owner, "STAFF", [item("NEW")])).toThrow();
    expect(() => clearVehicleBatch(owner, "STAFF", null, false)).toThrow();
    clearVehicleBatch(owner, "STAFF", null, true);
    expect(readVehicleBatch(owner, "STAFF")).toBeUndefined();
    expect(localStorage.getItem(otherKey)).toBe(otherRaw);
  });
});
