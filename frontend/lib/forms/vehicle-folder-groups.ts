export type VehicleFolderGroup = { name: string; files: File[] };

/** Keep a simple photos subfolder with root details, but separate sibling folders
 * or a nested details file from other files at the selected root. */
export function groupVehicleFolders(files: File[]): VehicleFolderGroup[] {
  const children = new Set<string>();
  let rootHasContent = false;
  let nestedHasText = false;
  for (const file of files) {
    const parts = file.webkitRelativePath.split("/").filter(Boolean);
    if (parts.length > 2) {
      children.add(parts[1]);
      if (file.name.toLowerCase().endsWith(".txt")) nestedHasText = true;
    } else if (file.name.toLowerCase().endsWith(".txt") || file.type.startsWith("image/"))
      rootHasContent = true;
  }
  if (children.size < 2 && !(rootHasContent && nestedHasText))
    return [{ name: "Selected folder", files }];
  const groups = new Map<string, File[]>();
  for (const file of files) {
    const parts = file.webkitRelativePath.split("/").filter(Boolean);
    const name = parts.length > 2 ? parts[1] : "";
    const group = groups.get(name) ?? [];
    group.push(file);
    groups.set(name, group);
  }
  return Array.from(groups, ([name, members]) => ({
    name: name || "Files in the selected folder",
    files: members,
  }));
}
