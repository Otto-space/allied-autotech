import { describe, expect, it } from "vitest";
import { groupVehicleFolders } from "@/lib/forms/vehicle-folder-groups";
function file(path: string) {
  const value = new File(["x"], path.split("/").at(-1)!);
  Object.defineProperty(value, "webkitRelativePath", { value: path });
  return value;
}
describe("vehicle folder groups", () => {
  it("keeps a single nested photos folder with root details", () => {
    const files = [file("stock/details.txt"), file("stock/photos/front.jpg")];
    expect(groupVehicleFolders(files)).toEqual([{ name: "Selected folder", files }]);
  });
  it("separates sibling vehicle folders and root files", () => {
    const files = [
      file("stock/a/details.txt"),
      file("stock/a/photos/1.jpg"),
      file("stock/b/2.jpg"),
      file("stock/readme.txt"),
    ];
    const groups = groupVehicleFolders(files);
    expect(groups.map((group) => [group.name, group.files.length])).toEqual([
      ["a", 2],
      ["b", 1],
      ["Files in the selected folder", 1],
    ]);
    expect(groups[0].files).toEqual(files.slice(0, 2));
  });
  it("does not combine root files with a nested vehicle description", () => {
    const files = [
      file("stock/details.txt"),
      file("stock/front.jpg"),
      file("stock/another/details.txt"),
      file("stock/another/front.jpg"),
    ];
    const groups = groupVehicleFolders(files);
    expect(groups.map((group) => [group.name, group.files.length])).toEqual([
      ["Files in the selected folder", 2],
      ["another", 2],
    ]);
  });
});
