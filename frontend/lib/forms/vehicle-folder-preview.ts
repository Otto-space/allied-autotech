import { parseVehicleText, type VehicleTextDraft } from "./vehicle-text-intake";
import type { VehicleFolderGroup } from "./vehicle-folder-groups";

export type VehicleFolderPreview = {
  name: string;
  photos: number;
  fields: VehicleTextDraft;
  features: string[];
  warnings: string[];
};

/** Read only bounded plain text; previews do not write vehicles or retain source text. */
export async function previewVehicleFolders(
  groups: readonly VehicleFolderGroup[],
): Promise<VehicleFolderPreview[]> {
  if (groups.length > 30) throw new Error("Choose no more than 30 folders at once.");
  const previews = await Promise.all(
    groups.map(async (group) => {
      const photos = group.files.filter((file) =>
        ["image/jpeg", "image/png", "image/webp"].includes(file.type),
      );
      const texts = group.files.filter((file) =>
        file.name.toLowerCase().endsWith(".txt"),
      );
      const warnings: string[] = [];
      let fields: VehicleTextDraft = {};
      let features: string[] = [];
      if (photos.length > 20)
        warnings.push("More than 20 photos; choose fewer before importing.");
      if (photos.some((file) => file.size === 0 || file.size > 10 * 1024 * 1024))
        warnings.push("At least one photo is empty or larger than 10 MiB.");
      if (texts.length > 1)
        warnings.push("More than one text file; choose details manually.");
      else if (texts.length === 0)
        warnings.push("No text file; enter vehicle details manually.");
      else if (texts[0].size > 16384) warnings.push("Text file exceeds 16 KB.");
      else {
        try {
          const result = parseVehicleText(await texts[0].text());
          fields = result.fields;
          features = result.features;
          if (result.conflicts.length) warnings.push("Conflicting details need review.");
        } catch {
          warnings.push("Text file could not be read.");
        }
      }
      const missing = (["stockNumber", "make", "model", "year"] as const).filter(
        (field) => !fields[field],
      );
      if (missing.length)
        warnings.push("Required details may be missing; review before saving.");
      return { name: group.name, photos: photos.length, fields, features, warnings };
    }),
  );
  const counts = new Map<string, number>();
  for (const preview of previews) {
    const stock = preview.fields.stockNumber?.trim().toUpperCase();
    if (stock) counts.set(stock, (counts.get(stock) ?? 0) + 1);
  }
  for (const preview of previews) {
    const stock = preview.fields.stockNumber?.trim().toUpperCase();
    if (stock && (counts.get(stock) ?? 0) > 1)
      preview.warnings.push("Stock number appears in multiple folders.");
  }
  return previews;
}
