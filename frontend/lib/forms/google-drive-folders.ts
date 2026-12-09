"use client";
import { z } from "zod";
import {
  boundedBytes,
  readSelectedDriveFiles,
  type DriveSelection,
} from "./google-drive-intake";
import type { VehicleFolderGroup } from "./vehicle-folder-groups";
const folder = "application/vnd.google-apps.folder";
const supported = new Set(["image/jpeg", "image/png", "image/webp", "text/plain"]);
const item = z.object({
  id: z.string().regex(/^[A-Za-z0-9_-]{1,256}$/),
  name: z.string().min(1).max(1024),
  mimeType: z.string().max(200),
  size: z
    .string()
    .regex(/^\d{1,12}$/)
    .optional(),
});
const listing = z.object({
  files: z.array(item).max(100),
  nextPageToken: z.string().max(2048).optional(),
  incompleteSearch: z.boolean().optional(),
});
const clean = (name: string) =>
  name
    .replace(/[\u0000-\u001f\u007f/\\]/g, "_")
    .trim()
    .slice(0, 180) || "Selected folder";
/** Selected folder only; no disk writes, bounded traversal and no silent partial results. */
export async function readDriveVehicleFolders(
  root: { id: string; name: string },
  token: string,
  signal: AbortSignal,
  request: typeof fetch = fetch,
): Promise<{ groups: VehicleFolderGroup[]; ignored: number }> {
  if (!/^[A-Za-z0-9_-]{1,256}$/.test(root.id) || !token || /[\r\n]/.test(token))
    throw new Error("The Drive folder could not be read.");
  const names = new Map<string, string>();
  const pending = [{ id: root.id, group: "", depth: 0 }],
    visited = new Set<string>(),
    seenFiles = new Set<string>(),
    groups = new Map<string, DriveSelection[]>();
  let ignored = 0,
    totalFiles = 0,
    totalSize = 0;
  while (pending.length) {
    signal.throwIfAborted();
    const current = pending.shift()!;
    if (visited.has(current.id) || visited.size >= 31)
      throw new Error("Choose no more than 30 vehicle folders.");
    visited.add(current.id);
    let page: string | undefined;
    const seenPages = new Set<string>();
    do {
      const url = new URL("https://www.googleapis.com/drive/v3/files");
      url.searchParams.set("q", `'${current.id}' in parents and trashed = false`);
      url.searchParams.set(
        "fields",
        "nextPageToken,incompleteSearch,files(id,name,mimeType,size)",
      );
      url.searchParams.set("pageSize", "100");
      url.searchParams.set("supportsAllDrives", "true");
      url.searchParams.set("includeItemsFromAllDrives", "true");
      if (page) url.searchParams.set("pageToken", page);
      const response = await request(url, {
        headers: { Authorization: `Bearer ${token}` },
        credentials: "omit",
        cache: "no-store",
        redirect: "error",
        referrerPolicy: "no-referrer",
        signal,
      });
      if (!response.ok) throw new Error("The selected Drive folder could not be read.");
      let data: z.infer<typeof listing>;
      try {
        data = listing.parse(
          JSON.parse(
            new TextDecoder("utf-8", { fatal: true }).decode(
              await boundedBytes(response, 1024 * 1024, signal),
            ),
          ),
        );
      } catch {
        throw new Error("The selected Drive folder could not be read completely.");
      }
      if (data.incompleteSearch)
        throw new Error("Google Drive returned an incomplete folder listing.");
      for (const entry of data.files) {
        if (entry.mimeType === folder) {
          if (current.depth >= 2)
            throw new Error(
              "Folders can be nested no more than two levels inside the selection.",
            );
          pending.push({
            id: entry.id,
            group: current.depth === 0 ? entry.id : current.group,
            depth: current.depth + 1,
          });
          if (current.depth === 0) groups.set(entry.id, []);
          names.set(entry.id, clean(entry.name));
          continue;
        }
        if (!supported.has(entry.mimeType)) {
          ignored++;
          continue;
        }
        if (seenFiles.has(entry.id))
          throw new Error("The selected Drive folder contains duplicate files.");
        seenFiles.add(entry.id);
        if (++totalFiles > 600 || !entry.size)
          throw new Error(
            "The folder has too many files or a file size could not be verified.",
          );
        const size = Number(entry.size),
          limit = entry.mimeType === "text/plain" ? 16384 : 10 * 1024 * 1024;
        if (
          !Number.isSafeInteger(size) ||
          size < 1 ||
          size > limit ||
          (totalSize += size) > 80 * 1024 * 1024
        )
          throw new Error("A file or the folder selection exceeds the size limit.");
        const key = current.group,
          files = groups.get(key) ?? [];
        files.push({ id: entry.id, name: clean(entry.name), mimeType: entry.mimeType });
        groups.set(key, files);
      }
      page = data.nextPageToken;
      if (page && (seenPages.has(page) || seenPages.size >= 10))
        throw new Error("The selected Drive folder could not be read completely.");
      if (page) seenPages.add(page);
    } while (page);
  }
  for (const selection of groups.values()) {
    if (
      selection.filter((file) => file.mimeType === "text/plain").length > 1 ||
      selection.filter((file) => file.mimeType !== "text/plain").length > 20
    )
      throw new Error(
        "Each vehicle folder can contain up to 20 photos and one text file.",
      );
  }
  const result: VehicleFolderGroup[] = [];
  let actualSize = 0;
  for (const [id, selection] of groups) {
    if (!selection.length) continue;
    const textFiles = selection.filter((file) => file.mimeType === "text/plain");
    const intake = await readSelectedDriveFiles(selection, token, signal, request);
    const files = [
      ...intake.photos,
      ...(intake.text === undefined
        ? []
        : [
            new File(
              [intake.text],
              textFiles[0]!.name.toLowerCase().endsWith(".txt")
                ? textFiles[0]!.name
                : `${textFiles[0]!.name}.txt`,
              { type: "text/plain" },
            ),
          ]),
    ];
    actualSize += files.reduce((sum, file) => sum + file.size, 0);
    if (actualSize > 80 * 1024 * 1024)
      throw new Error("The folder selection exceeds the size limit.");
    result.push({
      name: id ? (names.get(id) ?? "Vehicle folder") : clean(root.name),
      files,
    });
  }
  signal.throwIfAborted();
  if (!result.length)
    throw new Error(
      "No supported photos or text files were found in the selected folder.",
    );
  return { groups: result, ignored };
}
