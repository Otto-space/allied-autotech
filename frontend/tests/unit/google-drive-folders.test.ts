import { describe, expect, it, vi } from "vitest";
import { readDriveVehicleFolders } from "@/lib/forms/google-drive-folders";
const folder = "application/vnd.google-apps.folder";
const root = { id: "root", name: "Cars" };
function fake(entries: Record<string, unknown[]>, contents: Record<string, string>) {
  return vi.fn(async (address: string | URL | Request) => {
    const url = new URL(String(address));
    if (url.searchParams.has("q")) {
      const id = url.searchParams.get("q")!.match(/^'([^']+)'/)?.[1] ?? "";
      return new Response(JSON.stringify({ files: entries[id] ?? [] }));
    }
    const id = url.pathname.split("/").at(-1)!;
    return new Response(contents[id] ?? "missing", { status: contents[id] ? 200 : 404 });
  });
}
describe("Google Drive folder intake", () => {
  it("collects separate folders, nested photos, and text without writing records", async () => {
    const request = fake(
      {
        root: [
          { id: "a", name: "Car A", mimeType: folder },
          { id: "b", name: "Car B", mimeType: folder },
          { id: "skip", name: "notes.pdf", mimeType: "application/pdf" },
        ],
        a: [
          { id: "text1", name: "description", mimeType: "text/plain", size: "12" },
          { id: "photos", name: "Photos", mimeType: folder },
        ],
        photos: [{ id: "image1", name: "front.jpg", mimeType: "image/jpeg", size: "4" }],
        b: [{ id: "text2", name: "details.txt", mimeType: "text/plain", size: "11" }],
      },
      { text1: "Make: Toyota", text2: "Make: Honda", image1: "data" },
    );
    const result = await readDriveVehicleFolders(
      root,
      "synthetic-token",
      new AbortController().signal,
      request,
    );
    expect(result.ignored).toBe(1);
    expect(result.groups.map((group) => group.name)).toEqual(["Car A", "Car B"]);
    expect(result.groups[0]!.files.map((file) => file.name)).toEqual([
      "front.jpg",
      "description.txt",
    ]);
    expect(await result.groups[0]!.files[1]!.text()).toBe("Make: Toyota");
    expect(
      request.mock.calls.every((call) =>
        String(call[0]).startsWith("https://www.googleapis.com/drive/v3/files"),
      ),
    ).toBe(true);
  });
  it("rejects incomplete folder listings before downloading files", async () => {
    const request = vi.fn(
      async () => new Response(JSON.stringify({ files: [], incompleteSearch: true })),
    );
    await expect(
      readDriveVehicleFolders(root, "token", new AbortController().signal, request),
    ).rejects.toThrow("incomplete");
    expect(request).toHaveBeenCalledTimes(1);
  });
  it("rejects oversized and repeated files without importing partial results", async () => {
    const oversized = fake(
      {
        root: [{ id: "big", name: "big.jpg", mimeType: "image/jpeg", size: "10485761" }],
      },
      {},
    );
    await expect(
      readDriveVehicleFolders(root, "token", new AbortController().signal, oversized),
    ).rejects.toThrow("size limit");
    expect(oversized).toHaveBeenCalledTimes(1);
    const duplicate = fake(
      {
        root: [
          { id: "same", name: "a.txt", mimeType: "text/plain", size: "1" },
          { id: "same", name: "b.txt", mimeType: "text/plain", size: "1" },
        ],
      },
      {},
    );
    await expect(
      readDriveVehicleFolders(root, "token", new AbortController().signal, duplicate),
    ).rejects.toThrow("duplicate");
  });
});
