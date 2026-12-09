"use client";

export type DriveSelection = {
  id: string;
  name: string;
  mimeType: string;
};
export type DriveIntake = { photos: File[]; text?: string };
const imageTypes = new Set(["image/jpeg", "image/png", "image/webp"]);
const textType = "text/plain";
const maxImage = 10 * 1024 * 1024;
const maxText = 16 * 1024;

function safeName(name: string) {
  const cleaned = name
    .replace(/[\u0000-\u001f\u007f/\\]/g, "_")
    .trim()
    .slice(0, 180);
  return cleaned || "selected-photo";
}

export async function boundedBytes(
  response: Response,
  limit: number,
  signal: AbortSignal,
) {
  const length = response.headers.get("content-length");
  if (length && /^\d+$/.test(length) && Number(length) > limit)
    throw new Error("A selected file is larger than the allowed limit.");
  if (!response.body) throw new Error("The selected file could not be read.");
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      signal.throwIfAborted();
      const next = await reader.read();
      signal.throwIfAborted();
      if (next.done) break;
      total += next.value.byteLength;
      if (total > limit) {
        await reader.cancel();
        throw new Error("A selected file is larger than the allowed limit.");
      }
      chunks.push(next.value);
    }
  } finally {
    reader.releaseLock();
  }
  if (!total) throw new Error("A selected file is empty.");
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

/**
 * Retrieve only explicitly selected files from Google's fixed API origin.
 * The short-lived token is used in memory and is never sent to our backend.
 * No vehicle or photo is saved by this function.
 */
export async function readSelectedDriveFiles(
  selection: readonly DriveSelection[],
  accessToken: string,
  signal: AbortSignal,
  request: typeof fetch = fetch,
): Promise<DriveIntake> {
  if (!accessToken || !selection.length || selection.length > 21)
    throw new Error("Choose up to 20 photos and one text file.");
  const ids = new Set<string>();
  let photoCount = 0;
  let textCount = 0;
  for (const item of selection) {
    if (!/^[A-Za-z0-9_-]{1,256}$/.test(item.id) || ids.has(item.id))
      throw new Error("The selected files could not be verified.");
    ids.add(item.id);
    if (imageTypes.has(item.mimeType)) photoCount++;
    else if (item.mimeType === textType) textCount++;
    else throw new Error("Choose only JPEG, PNG, WebP or plain text files.");
  }
  if (photoCount > 20 || textCount > 1)
    throw new Error("Choose up to 20 photos and one text file.");

  const photos: File[] = [];
  let text: string | undefined;
  for (const item of selection) {
    signal.throwIfAborted();
    const url = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(item.id)}?alt=media&supportsAllDrives=true`;
    const response = await request(url, {
      headers: { Authorization: `Bearer ${accessToken}` },
      method: "GET",
      credentials: "omit",
      cache: "no-store",
      redirect: "error",
      referrerPolicy: "no-referrer",
      signal,
    });
    if (!response.ok) throw new Error("A selected Drive file could not be retrieved.");
    const bytes = await boundedBytes(
      response,
      item.mimeType === textType ? maxText : maxImage,
      signal,
    );
    if (item.mimeType === textType) {
      try {
        text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
      } catch {
        throw new Error("Choose a UTF-8 plain text file.");
      }
    } else {
      photos.push(new File([bytes], safeName(item.name), { type: item.mimeType }));
    }
  }
  signal.throwIfAborted();
  return { photos, ...(text === undefined ? {} : { text }) };
}
