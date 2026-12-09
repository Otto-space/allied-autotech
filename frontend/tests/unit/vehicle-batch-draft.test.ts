import { describe, expect, it } from "vitest";
import {
  buildVehicleBatchDraft,
  type VehicleBatchDraft,
} from "@/lib/admin/vehicle-batch-draft";
import type { VehicleFolderPreview } from "@/lib/forms/vehicle-folder-preview";
import { bookingId } from "../fixtures/work-vehicle-stock";
const branch = bookingId(101);
function draft(stockNumber: string): VehicleBatchDraft {
  return {
    stockNumber,
    make: "Toyota",
    model: "Camry",
    year: "2022",
    condition: "USED",
    reviewed: true,
  };
}
function preview(name: string): VehicleFolderPreview {
  return {
    name,
    photos: 1,
    fields: { color: "Blue", mileageKm: "35000", vin: "1HGCM82633A004352" },
    features: ["Sunroof"],
    warnings: [],
  };
}
function group(name: string) {
  return { name, files: [new File(["photo"], "front.jpg", { type: "image/jpeg" })] };
}
describe("vehicle batch review validation", () => {
  it("uses reviewed fields and carries recognized details and photos to the correct vehicle", () => {
    const result = buildVehicleBatchDraft(
      [group("one"), group("two")],
      [preview("one"), preview("two")],
      [draft("stock-1"), draft("stock-2")],
      branch,
      false,
    );
    expect(result.errors).toEqual([]);
    expect(result.items).toHaveLength(2);
    expect(result.items[0].body).toMatchObject({
      branchId: branch,
      stockNumber: "STOCK-1",
      make: "Toyota",
      mileageKm: 35000,
      color: "Blue",
      features: ["Sunroof"],
      condition: "USED",
    });
    expect(result.items[0].body).not.toHaveProperty("acquisitionCostKobo");
    expect(result.items[0].photos).toHaveLength(1);
  });
  it("requires an explicit condition, acknowledgement and valid branch", () => {
    for (const modified of [{ condition: "" }, { reviewed: false }]) {
      const result = buildVehicleBatchDraft(
        [group("one")],
        [preview("one")],
        [{ ...draft("A"), ...modified }],
        branch,
        true,
      );
      expect(result.items).toEqual([]);
      expect(result.errors).toHaveLength(1);
    }
    expect(
      buildVehicleBatchDraft([group("one")], [preview("one")], [draft("A")], "", true)
        .errors,
    ).toHaveLength(1);
  });
  it("fails the entire preparation for duplicate stocks, wrong folder pairing or invalid photos", () => {
    const groups = [group("one"), group("two")],
      previews = [preview("one"), preview("two")];
    expect(
      buildVehicleBatchDraft(
        groups,
        previews,
        [draft("same"), draft("SAME")],
        branch,
        true,
      ).items,
    ).toEqual([]);
    expect(
      buildVehicleBatchDraft(
        groups,
        [preview("two"), preview("one")],
        [draft("A"), draft("B")],
        branch,
        true,
      ).items,
    ).toEqual([]);
    groups[0].files = [new File([], "empty.jpg", { type: "image/jpeg" })];
    expect(
      buildVehicleBatchDraft(groups, previews, [draft("A"), draft("B")], branch, true)
        .items,
    ).toEqual([]);
  });
});
