"use client";
import { ApiError, invalidateSession } from "./client";
export async function fetchVehicleIntakePhoto(
  id: string,
  signal: AbortSignal,
): Promise<File> {
  if (!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(id))
    throw new Error("Invalid photo identifier");
  const requestSignal = AbortSignal.any([signal, AbortSignal.timeout(30000)]);
  const response = await fetch(`/api/v1/staff/vehicles/intake/messages/${id}/photo`, {
    headers: { Accept: "image/webp" },
    credentials: "include",
    cache: "no-store",
    redirect: "error",
    signal: requestSignal,
  });
  requestSignal.throwIfAborted();
  if (!response.ok) {
    const body: unknown = await response.json().catch(() => undefined);
    if (response.status === 401) invalidateSession();
    throw new ApiError(response.status, body);
  }
  if (
    response.headers.get("content-type")?.split(";")[0].trim() !== "image/webp" ||
    response.headers.get("x-vehicle-intake-id") !== id ||
    !response.body
  )
    throw new Error("Invalid photo response");
  const reader = response.body.getReader(),
    chunks: Uint8Array<ArrayBuffer>[] = [];
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > 10 * 1024 * 1024) throw new Error("Photo too large");
      chunks.push(new Uint8Array(value));
    }
  } finally {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
  requestSignal.throwIfAborted();
  const blob = new Blob(chunks, { type: "image/webp" });
  const header = new Uint8Array(await blob.slice(0, 12).arrayBuffer());
  if (
    header.length !== 12 ||
    String.fromCharCode(...header.slice(0, 4)) !== "RIFF" ||
    String.fromCharCode(...header.slice(8, 12)) !== "WEBP"
  )
    throw new Error("Invalid photo response");
  requestSignal.throwIfAborted();
  return new File([blob], `whatsapp-${id}.webp`, { type: "image/webp" });
}
