import { validateApiBaseUrl } from "./environment";
import { fetch as expoFetch } from "expo/fetch";

export type PublicMediaFetcher = (
  url: string,
  init: {
    method: "GET";
    headers: Record<string, string>;
    credentials: "omit";
    redirect: "error";
    cache: "no-store";
    signal: AbortSignal;
  },
) => Promise<Pick<Response, "ok" | "redirected" | "url" | "headers" | "blob">>;

// The installed Expo transport disables native cookies and redirect following.
export const fetchPublicMedia: PublicMediaFetcher = (url, init) => expoFetch(url, init);

/** Only the configured API's public image-content endpoint is approved.
 * No CDN, private route, credentials, query parameters or redirects. */
export function resolvePublicMediaUrl(baseUrl: string, value: string): string | null {
  try {
    const base = new URL(validateApiBaseUrl(baseUrl));
    if (
      value !== value.trim() ||
      /[\\%\s?#]/.test(value) ||
      value.startsWith("//") ||
      /(^|\/)\.{1,2}(\/|$)/.test(value)
    )
      return null;
    const url = new URL(value, `${base.origin}/`);
    if (
      url.origin !== base.origin ||
      url.username ||
      url.password ||
      url.search ||
      url.hash ||
      !/^\/api\/v1\/public\/media\/images\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        url.pathname,
      )
    )
      return null;
    return url.href;
  } catch {
    return null;
  }
}

const maxImageBytes = 10 * 1024 * 1024;

/** Fetch bytes without session credentials, then render a local data URI.
 * This avoids handing a remote URL to Image's platform-specific cookie loader. */
export async function loadPublicMedia(
  base: string,
  value: string,
  fetcher: PublicMediaFetcher,
  signal: AbortSignal,
): Promise<string> {
  const url = resolvePublicMediaUrl(base, value);
  if (!url) throw new Error("Unsupported public image URL");
  const response = await fetcher(url, {
    method: "GET",
    headers: { Accept: "image/jpeg,image/png,image/webp" },
    credentials: "omit",
    redirect: "error",
    cache: "no-store",
    signal,
  });
  const type = response.headers.get("Content-Type")?.split(";")[0].trim().toLowerCase();
  if (
    !response.ok ||
    response.redirected ||
    (response.url && response.url !== url) ||
    !type ||
    !["image/jpeg", "image/png", "image/webp"].includes(type) ||
    Number(response.headers.get("Content-Length")) > maxImageBytes
  )
    throw new Error("Public image unavailable");
  const blob = await response.blob();
  if (!blob.size || blob.size > maxImageBytes || signal.aborted)
    throw new Error("Public image unavailable");
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    const abort = () => {
      reader.abort();
      reject(new Error("Image cancelled"));
    };
    const cleanup = () => signal.removeEventListener("abort", abort);
    reader.onload = () => {
      cleanup();
      if (
        typeof reader.result === "string" &&
        reader.result.startsWith(`data:${type};base64,`)
      )
        resolve(reader.result);
      else reject(new Error("Invalid image data"));
    };
    reader.onerror = () => {
      cleanup();
      reject(new Error("Invalid image data"));
    };
    reader.onabort = () => {
      cleanup();
      reject(new Error("Image cancelled"));
    };
    signal.addEventListener("abort", abort, { once: true });
    if (signal.aborted) {
      cleanup();
      reject(new Error("Image cancelled"));
      return;
    }
    try {
      reader.readAsDataURL(blob);
    } catch {
      cleanup();
      reject(new Error("Invalid image data"));
    }
  });
}
