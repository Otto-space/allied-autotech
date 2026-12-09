"use client";

import { useState } from "react";
import { newVehicleLotNumber } from "@/lib/admin/vehicle-lot-number";
import {
  buildVehicleBatchDraft,
  type VehicleBatchDraft,
  type VehicleBatchDraftResult,
} from "@/lib/admin/vehicle-batch-draft";
import { vehicleEnums } from "@/lib/api/staff-vehicle-schemas";
import { vehicleLabel } from "@/lib/vehicle-discovery";
import type { VehicleFolderPreview } from "@/lib/forms/vehicle-folder-preview";
import type { VehicleFolderGroup } from "@/lib/forms/vehicle-folder-groups";
import type { ReviewedBatchVehicle } from "@/lib/admin/vehicle-stock-batch";

/** Review every draft before asking for batch creation confirmation. */
export function VehicleBatchDraftReview({
  groups,
  previews,
  branchId,
  includeCost,
  onReviewBatch,
}: {
  groups: VehicleFolderGroup[];
  previews: VehicleFolderPreview[];
  branchId: string;
  includeCost: boolean;
  onReviewBatch: (items: ReviewedBatchVehicle[]) => void;
}) {
  const [drafts, setDrafts] = useState<VehicleBatchDraft[]>(() =>
    previews.map((preview) => ({
      stockNumber: newVehicleLotNumber(),
      make: preview.fields.make ?? "",
      model: preview.fields.model ?? "",
      year: preview.fields.year ?? "",
      condition: "",
      reviewed: false,
    })),
  );
  const [result, setResult] = useState<VehicleBatchDraftResult | null>(null);
  const [checkedBranch, setCheckedBranch] = useState("");
  function edit(index: number, patch: Partial<VehicleBatchDraft>) {
    setDrafts((current) =>
      current.map((draft, row) =>
        row === index ? { ...draft, ...patch, reviewed: false } : draft,
      ),
    );
    setResult(null);
  }
  return (
    <section className="vc-batch-review" aria-labelledby="vehicle-batch-review-title">
      <h3 id="vehicle-batch-review-title">Review vehicle folders</h3>
      <p>
        Check each vehicle and choose its condition. Checking details does not create
        records or upload photos.
      </p>
      {drafts.map((draft, index) => {
        const preview = previews[index];
        const extras = Object.entries(preview.fields).filter(
          ([key]) => !["stockNumber", "make", "model", "year"].includes(key),
        );
        const error = result?.errors.find((entry) => entry.index === index);
        return (
          <fieldset key={index} className="vc-batch-vehicle">
            <legend>
              {preview.name} · {preview.photos}{" "}
              {preview.photos === 1 ? "photo" : "photos"}
            </legend>
            {(
              [
                ["stockNumber", "Lot number"],
                ["make", "Make"],
                ["model", "Model"],
                ["year", "Model year"],
              ] as const
            ).map(([field, label]) => (
              <div className="field" key={field}>
                <label htmlFor={`batch-${index}-${field}`}>
                  {label}
                  <span className="sr-only"> for {preview.name}</span>
                </label>
                <input
                  id={`batch-${index}-${field}`}
                  value={draft[field]}
                  readOnly={field === "stockNumber"}
                  maxLength={field === "stockNumber" ? 40 : field === "year" ? 4 : 80}
                  onChange={(event) => edit(index, { [field]: event.target.value })}
                />
              </div>
            ))}
            <div className="field">
              <label htmlFor={`batch-${index}-condition`}>
                Condition<span className="sr-only"> for {preview.name}</span>
              </label>
              <select
                id={`batch-${index}-condition`}
                value={draft.condition}
                onChange={(event) => edit(index, { condition: event.target.value })}
              >
                <option value="">Choose condition</option>
                {vehicleEnums.condition.map((value) => (
                  <option key={value} value={value}>
                    {vehicleLabel(value)}
                  </option>
                ))}
              </select>
            </div>
            {extras.length > 0 && (
              <dl>
                {extras.map(([key, value]) => (
                  <div key={key}>
                    <dt>{vehicleLabel(key.replace(/([a-z])([A-Z])/g, "$1 $2"))}</dt>
                    <dd>{value}</dd>
                  </div>
                ))}
              </dl>
            )}
            {preview.features.length > 0 && (
              <p>Features: {preview.features.join(", ")}</p>
            )}
            {preview.warnings.length > 0 && <p>{preview.warnings.join(" ")}</p>}
            <label className="check-label">
              <input
                type="checkbox"
                checked={draft.reviewed}
                onChange={(event) => {
                  const checked = event.target.checked;
                  setDrafts((current) =>
                    current.map((row, position) =>
                      position === index ? { ...row, reviewed: checked } : row,
                    ),
                  );
                  setResult(null);
                }}
              />{" "}
              I reviewed this vehicle and the suggested details.
            </label>
            {error && (
              <p className="field-error" role="alert">
                {error.message}
              </p>
            )}
          </fieldset>
        );
      })}
      <button
        type="button"
        className="button secondary"
        onClick={() => {
          setCheckedBranch(branchId);
          setResult(
            buildVehicleBatchDraft(groups, previews, drafts, branchId, includeCost),
          );
        }}
      >
        Check batch details
      </button>
      {result && checkedBranch === branchId && (
        <p role="status">
          {result.errors.length
            ? "Some vehicles need attention before they can be prepared."
            : `${result.items.length} vehicles passed validation. Review the batch before creating records.`}
        </p>
      )}
      {result && !result.errors.length && checkedBranch === branchId && (
        <button
          type="button"
          className="button"
          onClick={() => {
            const fresh = buildVehicleBatchDraft(
              groups,
              previews,
              drafts,
              branchId,
              includeCost,
            );
            if (fresh.errors.length) {
              setResult(fresh);
              return;
            }
            onReviewBatch(fresh.items);
          }}
        >
          Review batch for creation
        </button>
      )}
    </section>
  );
}
