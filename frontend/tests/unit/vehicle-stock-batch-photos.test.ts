// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setDraftIdentity } from "@/lib/forms/drafts";
import { takeVehiclePhotos, clearVehiclePhotos } from "@/lib/forms/vehicle-photo-handoff";
import {
  markStockCreation,
  confirmStockCreation,
  clearStockCreation,
} from "@/lib/admin/vehicle-stock-creation";
import {
  startVehicleBatch,
  checkpointVehicleBatch,
} from "@/lib/admin/vehicle-stock-batch-checkpoint";
import {
  cacheBatchVehiclePhotos,
  handoffBatchVehiclePhotos,
  clearBatchVehiclePhotos,
} from "@/lib/admin/vehicle-stock-batch-photos";
import type { ReviewedBatchVehicle } from "@/lib/admin/vehicle-stock-batch";
import { bookingId } from "../fixtures/work-vehicle-stock";
const owner = bookingId(302),
  role = "ADMIN",
  branch = bookingId(101);
function item(stockNumber: string, photo: File): ReviewedBatchVehicle {
  return {
    body: { branchId: branch, stockNumber } as ReviewedBatchVehicle["body"],
    photos: [photo],
  };
}
beforeEach(() => {
  sessionStorage.clear();
  localStorage.clear();
  setDraftIdentity(`${owner}:${role}`);
});
afterEach(() => {
  clearBatchVehiclePhotos();
  clearVehiclePhotos();
  setDraftIdentity(null);
  vi.useRealTimers();
});
describe("batch photo handoff", () => {
  it("associates each photo only with its confirmed vehicle", async () => {
    const first = new File(["a"], "a.jpg", { type: "image/jpeg" }),
      second = new File(["b"], "b.jpg", { type: "image/jpeg" });
    const batch = startVehicleBatch(owner, role, [item("A", first), item("B", second)]);
    const one = markStockCreation(owner, role, "A", branch);
    confirmStockCreation(owner, role, one, bookingId(9000));
    await checkpointVehicleBatch(
      owner,
      role,
      batch.id,
      { index: 0, vehicleId: bookingId(9000), stockNumber: "A" },
      [first],
    );
    cacheBatchVehiclePhotos(owner, role, batch.id, bookingId(9000), [first]);
    clearStockCreation(owner, role, one.token);
    const two = markStockCreation(owner, role, "B", branch);
    confirmStockCreation(owner, role, two, bookingId(9001));
    await checkpointVehicleBatch(
      owner,
      role,
      batch.id,
      { index: 1, vehicleId: bookingId(9001), stockNumber: "B" },
      [second],
    );
    cacheBatchVehiclePhotos(owner, role, batch.id, bookingId(9001), [second]);
    expect(handoffBatchVehiclePhotos(owner, role, batch.id, bookingId(9001))).toBe(true);
    expect(takeVehiclePhotos(`${owner}:${role}`, bookingId(9001))).toEqual([second]);
    expect(handoffBatchVehiclePhotos(owner, role, batch.id, bookingId(9000))).toBe(true);
    expect(takeVehiclePhotos(`${owner}:${role}`, bookingId(9000))).toEqual([first]);
    expect(handoffBatchVehiclePhotos(owner, role, batch.id, bookingId(9000))).toBe(false);
  });
  it("does not cache files for an unconfirmed vehicle or different account", () => {
    const photo = new File(["a"], "a.jpg", { type: "image/jpeg" });
    const batch = startVehicleBatch(owner, role, [item("A", photo)]);
    expect(() =>
      cacheBatchVehiclePhotos(owner, role, batch.id, bookingId(9000), [photo]),
    ).toThrow();
    setDraftIdentity(`${bookingId(999)}:${role}`);
    expect(() =>
      handoffBatchVehiclePhotos(owner, role, batch.id, bookingId(9000)),
    ).toThrow();
  });
  it("drops cached photos after expiry or a session change", async () => {
    vi.useFakeTimers();
    const photo = new File(["a"], "a.jpg", { type: "image/jpeg" });
    const batch = startVehicleBatch(owner, role, [item("A", photo)]);
    const pending = markStockCreation(owner, role, "A", branch);
    confirmStockCreation(owner, role, pending, bookingId(9000));
    await checkpointVehicleBatch(
      owner,
      role,
      batch.id,
      { index: 0, vehicleId: bookingId(9000), stockNumber: "A" },
      [photo],
    );
    cacheBatchVehiclePhotos(owner, role, batch.id, bookingId(9000), [photo]);
    vi.advanceTimersByTime(30 * 60 * 1000 + 1);
    expect(handoffBatchVehiclePhotos(owner, role, batch.id, bookingId(9000))).toBe(false);
    cacheBatchVehiclePhotos(owner, role, batch.id, bookingId(9000), [photo]);
    window.dispatchEvent(new Event("aat:session-changed"));
    expect(handoffBatchVehiclePhotos(owner, role, batch.id, bookingId(9000))).toBe(false);
  });
});
