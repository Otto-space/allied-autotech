import {
  recordSchema,
  vehicleDefaults,
  vehicleRecordBody,
} from "@/lib/forms/vehicle-record";
import { validateAssetFile } from "@/lib/api/vehicle-assets";
import type { VehicleFolderPreview } from "@/lib/forms/vehicle-folder-preview";
import type { VehicleFolderGroup } from "@/lib/forms/vehicle-folder-groups";
import type { ReviewedBatchVehicle } from "@/lib/admin/vehicle-stock-batch";

export type VehicleBatchDraft = {
  stockNumber: string;
  make: string;
  model: string;
  year: string;
  condition: string;
  reviewed: boolean;
};
export type VehicleBatchDraftResult = {
  items: ReviewedBatchVehicle[];
  errors: { index: number; message: string }[];
};
/** Build a request only after explicit review and the same validation as single creation. */
export function buildVehicleBatchDraft(
  groups: readonly VehicleFolderGroup[],
  previews: readonly VehicleFolderPreview[],
  drafts: readonly VehicleBatchDraft[],
  branchId: string,
  includeCost: boolean,
): VehicleBatchDraftResult {
  const errors: VehicleBatchDraftResult["errors"] = [],
    items: ReviewedBatchVehicle[] = [];
  if (
    !groups.length ||
    groups.length > 30 ||
    groups.length !== previews.length ||
    groups.length !== drafts.length
  )
    return {
      items: [],
      errors: [{ index: -1, message: "The folder review is incomplete." }],
    };
  const seen = new Set<string>();
  groups.forEach((group, index) => {
    const preview = previews[index],
      draft = drafts[index];
    if (group.name !== preview.name || !draft.reviewed) {
      errors.push({ index, message: "Review and acknowledge this vehicle." });
      return;
    }
    const photos = group.files.filter((file) =>
      ["image/jpeg", "image/png", "image/webp"].includes(file.type),
    );
    if (photos.length > 20) {
      errors.push({ index, message: "Choose no more than 20 photos." });
      return;
    }
    try {
      photos.forEach((file) => validateAssetFile(file, "IMAGE"));
    } catch {
      errors.push({ index, message: "One or more photos are invalid or too large." });
      return;
    }
    const value = recordSchema.safeParse({
      ...vehicleDefaults(undefined, branchId),
      ...preview.fields,
      stockNumber: draft.stockNumber,
      make: draft.make,
      model: draft.model,
      year: draft.year,
      condition: draft.condition,
      features: preview.features.map((value) => ({ value })),
    });
    if (!value.success) {
      errors.push({
        index,
        message: value.error.issues[0]?.message ?? "Check this vehicle's details.",
      });
      return;
    }
    const stockNumber = value.data.stockNumber.toUpperCase();
    if (seen.has(stockNumber)) {
      errors.push({ index, message: "Lot number is repeated in this batch." });
      return;
    }
    seen.add(stockNumber);
    items.push({
      body: { ...vehicleRecordBody(value.data, includeCost), branchId, stockNumber },
      photos,
    });
  });
  return errors.length ? { items: [], errors } : { items, errors: [] };
}
