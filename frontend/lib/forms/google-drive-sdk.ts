"use client";

import type { GooglePickerRuntime } from "./google-drive-picker";

type Gapi = {
  load: (
    name: string,
    options: {
      callback: () => void;
      onerror: () => void;
      ontimeout: () => void;
      timeout: number;
    },
  ) => void;
};
type GoogleWindow = Window & { gapi?: Gapi; google?: GooglePickerRuntime };

function script(
  src: string,
  available: () => boolean,
  signal: AbortSignal,
): Promise<void> {
  if (available()) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const element = document.createElement("script");
    let settled = false;
    const finish = (error?: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal.removeEventListener("abort", abort);
      element.onload = null;
      element.onerror = null;
      if (error) {
        element.remove();
        reject(error);
      } else resolve();
    };
    const abort = () =>
      finish(new DOMException("Google Drive loading cancelled.", "AbortError"));
    const timer = setTimeout(
      () => finish(new Error("Google Drive took too long to load.")),
      15000,
    );
    element.async = true;
    element.src = src;
    element.onload = () =>
      available() ? finish() : finish(new Error("Google Drive could not be loaded."));
    element.onerror = () => finish(new Error("Google Drive could not be loaded."));
    if (signal.aborted) return abort();
    signal.addEventListener("abort", abort, { once: true });
    document.head.appendChild(element);
  });
}

/** Load only the fixed Google SDK URLs, after staff choose to connect. */
export async function loadGoogleDriveSdk(
  signal: AbortSignal,
): Promise<GooglePickerRuntime> {
  const browser = window as GoogleWindow;
  await Promise.all([
    script("https://apis.google.com/js/api.js", () => !!browser.gapi?.load, signal),
    script(
      "https://accounts.google.com/gsi/client",
      () => !!browser.google?.accounts?.oauth2,
      signal,
    ),
  ]);
  signal.throwIfAborted();
  if (!browser.gapi) throw new Error("Google Drive could not be loaded.");
  await new Promise<void>((resolve, reject) => {
    let settled = false;
    const finish = (error?: Error) => {
      if (settled) return;
      settled = true;
      signal.removeEventListener("abort", abort);
      if (error) reject(error);
      else resolve();
    };
    const abort = () =>
      finish(new DOMException("Google Drive loading cancelled.", "AbortError"));
    if (signal.aborted) return abort();
    signal.addEventListener("abort", abort, { once: true });
    browser.gapi!.load("picker", {
      callback: () => finish(),
      onerror: () => finish(new Error("Google Drive picker could not be loaded.")),
      ontimeout: () => finish(new Error("Google Drive picker took too long to load.")),
      timeout: 15000,
    });
  });
  signal.throwIfAborted();
  if (!browser.google?.picker || !browser.google.accounts?.oauth2)
    throw new Error("Google Drive picker could not be loaded.");
  return browser.google;
}
