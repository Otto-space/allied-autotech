// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { setDraftIdentity } from "@/lib/forms/drafts";
import {
  recordSchema,
  vehicleDefaults,
  vehicleRecordBody,
} from "@/lib/forms/vehicle-record";
import {
  createReviewedVehicleBatch,
  type ReviewedBatchVehicle,
} from "@/lib/admin/vehicle-stock-batch";
import {
  checkpointVehicleBatch,
  readVehicleBatch,
  startVehicleBatch,
} from "@/lib/admin/vehicle-stock-batch-checkpoint";
import { readStockCreation } from "@/lib/admin/vehicle-stock-creation";
import { bookingId, stockRecord } from "../fixtures/work-vehicle-stock";
const send = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api/client", () => ({ apiRequest: send }));
const owner = bookingId(302),
  role = "ADMIN",
  branch = bookingId(101);
function item(stockNumber: string): ReviewedBatchVehicle {
  const values = recordSchema.parse({
    ...vehicleDefaults(undefined, branch),
    stockNumber,
    make: "Toyota",
    model: "Camry",
    year: "2022",
  });
  return {
    body: { ...vehicleRecordBody(values), branchId: branch, stockNumber },
    photos: [new File(["private image"], "private.jpg", { type: "image/jpeg" })],
  };
}
beforeEach(() => {
  sessionStorage.clear();
  localStorage.clear();
  setDraftIdentity(`${owner}:${role}`);
  send.mockReset();
});
afterEach(() => {
  setDraftIdentity(null);
});
it("records the first confirmed vehicle and retains the second uncertain request without sending the third", async () => {
  const items = [item("BATCH-A"), item("BATCH-B"), item("BATCH-C")];
  const batch = startVehicleBatch(owner, role, items);
  send.mockImplementationOnce(async (_url, options) => ({
    data: {
      ...stockRecord(),
      ...options.body,
      id: bookingId(9000),
      listings: [],
      images: [],
      documents: [],
      conditionReports: [],
    },
  }));
  send.mockRejectedValueOnce(new Error("synthetic lost response"));
  const result = await createReviewedVehicleBatch({
    owner,
    role,
    items,
    signal: new AbortController().signal,
    checkAccess: async () => {},
    recordConfirmed: (row, photos) =>
      checkpointVehicleBatch(owner, role, batch.id, row, photos),
  });
  expect(result).toMatchObject({
    stoppedAt: 1,
    reason: "uncertain",
    confirmed: [{ vehicleId: bookingId(9000) }],
  });
  expect(readVehicleBatch(owner, role)).toMatchObject({
    entries: [
      { vehicleId: bookingId(9000), photoCount: 1 },
      { vehicleId: null },
      { vehicleId: null },
    ],
  });
  expect(readStockCreation(owner, role)).toMatchObject({
    kind: "pending",
    stockNumber: "BATCH-B",
  });
  expect(send).toHaveBeenCalledTimes(2);
  expect(JSON.stringify(localStorage)).not.toContain("private.jpg");
  expect(JSON.stringify(sessionStorage)).not.toContain("private.jpg");
  expect(JSON.stringify(sessionStorage)).not.toContain("private image");
});
