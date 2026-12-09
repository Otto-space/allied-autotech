"use client";

import { readDriveVehicleFolders } from "./google-drive-folders";

import type { GoogleDrivePickerConfig } from "../google-drive-picker-config";
import {
  readSelectedDriveFiles,
  type DriveIntake,
  type DriveSelection,
} from "./google-drive-intake";

type TokenResponse = { access_token?: string; error?: string };
type PickerResponse = { action?: string; docs?: unknown };
type TokenClient = {
  callback: (response: TokenResponse) => void;
  requestAccessToken: (options: { prompt: string }) => void;
};
type PickerInstance = { setVisible: (visible: boolean) => void; dispose: () => void };
type PickerView = {
  setMimeTypes: (mimeTypes: string) => PickerView;
  setIncludeFolders: (include: boolean) => PickerView;
  setSelectFolderEnabled: (enabled: boolean) => PickerView;
};
type PickerBuilder = {
  addView: (view: PickerView) => PickerBuilder;
  enableFeature: (feature: unknown) => PickerBuilder;
  setOAuthToken: (token: string) => PickerBuilder;
  setDeveloperKey: (key: string) => PickerBuilder;
  setAppId: (id: string) => PickerBuilder;
  setCallback: (callback: (response: PickerResponse) => void) => PickerBuilder;
  build: () => PickerInstance;
};
export type GooglePickerRuntime = {
  accounts: {
    oauth2: {
      initTokenClient: (options: {
        client_id: string;
        scope: string;
        callback: (response: TokenResponse) => void;
        error_callback: () => void;
      }) => TokenClient;
    };
  };
  picker: {
    DocsView: new () => PickerView;
    PickerBuilder: new () => PickerBuilder;
    Feature: { MULTISELECT_ENABLED: unknown };
    Action: { PICKED: string; CANCEL: string };
  };
};

function selectionOf(value: unknown): DriveSelection[] {
  if (!Array.isArray(value)) throw new Error("The Drive selection could not be read.");
  return value.map((item: unknown) => {
    if (
      !item ||
      typeof item !== "object" ||
      !("id" in item) ||
      !("name" in item) ||
      !("mimeType" in item) ||
      typeof item.id !== "string" ||
      typeof item.name !== "string" ||
      typeof item.mimeType !== "string"
    )
      throw new Error("The Drive selection could not be read.");
    return { id: item.id, name: item.name, mimeType: item.mimeType };
  });
}

/**
 * Invoke from a user gesture after Google's SDK has loaded. Only the selected
 * files are read, and the token remains in the callback's memory.
 */
function chooseGoogleDrive<T>(
  config: GoogleDrivePickerConfig,
  google: GooglePickerRuntime,
  signal: AbortSignal,
  read: (selection: DriveSelection[], token: string, signal: AbortSignal) => Promise<T>,
  mode: "files" | "folder",
): Promise<T | null> {
  return new Promise((resolve, reject) => {
    let settled = false;
    let reading = false;
    let picker: PickerInstance | undefined;
    const finish = (value?: T | null, failure?: Error) => {
      if (settled) return;
      settled = true;
      signal.removeEventListener("abort", aborted);
      try {
        picker?.setVisible(false);
        picker?.dispose();
      } catch {
        // The external picker may already have closed.
      }
      if (failure) reject(failure);
      else resolve(value ?? null);
    };
    const aborted = () =>
      finish(undefined, new DOMException("Drive selection cancelled.", "AbortError"));
    if (signal.aborted) return aborted();
    signal.addEventListener("abort", aborted, { once: true });
    try {
      const client = google.accounts.oauth2.initTokenClient({
        client_id: config.clientId,
        scope:
          mode === "folder"
            ? "https://www.googleapis.com/auth/drive.readonly"
            : "https://www.googleapis.com/auth/drive.file",
        callback: () => {},
        error_callback: () =>
          finish(undefined, new Error("Google authorization did not complete.")),
      });
      client.callback = (response) => {
        if (settled) return;
        if (
          response.error ||
          typeof response.access_token !== "string" ||
          !response.access_token
        ) {
          finish(undefined, new Error("Google authorization did not complete."));
          return;
        }
        const token = response.access_token;
        try {
          const view = new google.picker.DocsView()
            .setMimeTypes(
              mode === "folder"
                ? "application/vnd.google-apps.folder"
                : "image/jpeg,image/png,image/webp,text/plain",
            )
            .setIncludeFolders(true);
          if (mode === "folder") view.setSelectFolderEnabled(true);
          picker = new google.picker.PickerBuilder()
            .addView(view)
            .enableFeature(google.picker.Feature.MULTISELECT_ENABLED)
            .setOAuthToken(token)
            .setDeveloperKey(config.apiKey)
            .setAppId(config.appId)
            .setCallback((result) => {
              if (settled || reading) return;
              if (result.action === google.picker.Action.CANCEL) return finish(null);
              if (result.action !== google.picker.Action.PICKED) return;
              let selection: DriveSelection[];
              try {
                selection = selectionOf(result.docs);
              } catch {
                finish(undefined, new Error("The Drive selection could not be read."));
                return;
              }
              reading = true;
              void read(selection, token, signal).then(
                (value) => finish(value),
                () =>
                  finish(
                    undefined,
                    new Error("The selected Drive files could not be imported."),
                  ),
              );
            })
            .build();
          picker.setVisible(true);
        } catch {
          finish(undefined, new Error("Google Drive selection could not be opened."));
        }
      };
      client.requestAccessToken({ prompt: "consent" });
    } catch {
      finish(undefined, new Error("Google authorization could not be started."));
    }
  });
}

export function chooseGoogleDriveFiles(
  config: GoogleDrivePickerConfig,
  google: GooglePickerRuntime,
  signal: AbortSignal,
  read: typeof readSelectedDriveFiles = readSelectedDriveFiles,
): Promise<DriveIntake | null> {
  return chooseGoogleDrive(config, google, signal, read, "files");
}
export function chooseGoogleDriveFolder(
  config: GoogleDrivePickerConfig,
  google: GooglePickerRuntime,
  signal: AbortSignal,
  read: typeof readDriveVehicleFolders = readDriveVehicleFolders,
) {
  return chooseGoogleDrive(
    config,
    google,
    signal,
    async (selection, token, currentSignal) => {
      if (
        selection.length !== 1 ||
        selection[0]!.mimeType !== "application/vnd.google-apps.folder"
      )
        throw new Error("Choose one Drive folder.");
      return read(selection[0]!, token, currentSignal);
    },
    "folder",
  );
}
