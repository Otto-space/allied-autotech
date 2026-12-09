import { describe, expect, it } from "vitest";
import { previewVehicleFolders } from "@/lib/forms/vehicle-folder-preview";

describe("vehicle folder previews", () => {
  it("summarizes separate folders without storing source text", async () => {
    const first = new File(
      ["Make: Toyota\nModel: Camry\nYear: 2022\nStock number: ONE\nprivate sender note"],
      "details.txt",
      { type: "text/plain" },
    );
    const photo = new File(["image"], "front.jpg", { type: "image/jpeg" });
    const second = new File(["Make: Honda\nMake: Lexus"], "details.txt", {
      type: "text/plain",
    });
    const previews = await previewVehicleFolders([
      { name: "first", files: [first, photo] },
      { name: "second", files: [second] },
    ]);
    expect(previews[0]).toMatchObject({
      name: "first",
      photos: 1,
      fields: { make: "Toyota", model: "Camry", year: "2022", stockNumber: "ONE" },
      warnings: [],
    });
    expect(previews[1].warnings).toContain("Conflicting details need review.");
    expect(JSON.stringify(previews)).not.toContain("private sender note");
  });
  it("warns on oversized text, photos and missing details, and bounds group count", async () => {
    const details = new File(["x".repeat(16385)], "details.txt");
    const photos = Array.from(
      { length: 21 },
      () => new File([""], "p.jpg", { type: "image/jpeg" }),
    );
    const result = await previewVehicleFolders([
      { name: "oversized", files: [details, ...photos] },
    ]);
    expect(result[0].warnings).toHaveLength(4);
    await expect(
      previewVehicleFolders(Array.from({ length: 31 }, () => ({ name: "x", files: [] }))),
    ).rejects.toThrow("30 folders");
  });
  it("flags stock numbers repeated across folders regardless of case", async () => {
    const groups = ["abc-1", "ABC-1"].map((stock, index) => ({
      name: `car-${index}`,
      files: [new File([`Stock number: ${stock}`], "details.txt")],
    }));
    const previews = await previewVehicleFolders(groups);
    expect(
      previews.every((preview) =>
        preview.warnings.includes("Stock number appears in multiple folders."),
      ),
    ).toBe(true);
  });
});
