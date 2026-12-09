import { describe, expect, it, vi } from "vitest";
import {
  chooseGoogleDriveFiles,
  chooseGoogleDriveFolder,
  type GooglePickerRuntime,
} from "@/lib/forms/google-drive-picker";

const config = { clientId: "client", apiKey: "key", appId: "123456" };

function fakeGoogle() {
  let pickerCallback: (value: { action: string; docs?: unknown }) => void = () => {};
  let options:
    { scope: string; client_id: string; error_callback: () => void } | undefined;
  const requestAccessToken = vi.fn();
  const client = {
    callback: (value: { access_token?: string; error?: string }) => {
      void value;
    },
    requestAccessToken,
  };
  const close = vi.fn();
  const visible = vi.fn();
  class View {
    setMimeTypes = vi.fn(() => this);
    setIncludeFolders = vi.fn(() => this);
    setSelectFolderEnabled = vi.fn(() => this);
  }
  class Builder {
    addView = vi.fn(() => this);
    enableFeature = vi.fn(() => this);
    setOAuthToken = vi.fn(() => this);
    setDeveloperKey = vi.fn(() => this);
    setAppId = vi.fn(() => this);
    setCallback = (callback: typeof pickerCallback) => {
      pickerCallback = callback;
      return this;
    };
    build = () => ({ setVisible: visible, dispose: close });
  }
  const google = {
    accounts: {
      oauth2: {
        initTokenClient: (input: typeof options) => {
          options = input;
          return client;
        },
      },
    },
    picker: {
      DocsView: View,
      PickerBuilder: Builder,
      Feature: { MULTISELECT_ENABLED: "multi" },
      Action: { PICKED: "picked", CANCEL: "cancel" },
    },
  } as unknown as GooglePickerRuntime;
  return {
    google,
    client,
    requestAccessToken,
    visible,
    close,
    getOptions: () => options,
    select: (data: { action: string; docs?: unknown }) => pickerCallback(data),
  };
}

describe("Google Drive picker", () => {
  it("requests limited access and imports only the selected files", async () => {
    const fake = fakeGoogle();
    const read = vi.fn(async () => ({ photos: [], text: "Make: Genesis" }));
    const controller = new AbortController();
    const result = chooseGoogleDriveFiles(config, fake.google, controller.signal, read);
    expect(fake.getOptions()?.scope).toBe("https://www.googleapis.com/auth/drive.file");
    expect(fake.requestAccessToken).toHaveBeenCalledWith({ prompt: "consent" });
    fake.client.callback({ access_token: "synthetic-token" });
    fake.select({
      action: "picked",
      docs: [{ id: "file_1", name: "details.txt", mimeType: "text/plain" }],
    });
    await expect(result).resolves.toEqual({ photos: [], text: "Make: Genesis" });
    expect(read).toHaveBeenCalledWith(
      [{ id: "file_1", name: "details.txt", mimeType: "text/plain" }],
      "synthetic-token",
      controller.signal,
    );
    expect(fake.close).toHaveBeenCalledOnce();
  });

  it("returns without reading files when the user cancels", async () => {
    const fake = fakeGoogle();
    const read = vi.fn();
    const result = chooseGoogleDriveFiles(
      config,
      fake.google,
      new AbortController().signal,
      read,
    );
    fake.client.callback({ access_token: "synthetic-token" });
    fake.select({ action: "cancel" });
    await expect(result).resolves.toBeNull();
    expect(read).not.toHaveBeenCalled();
  });

  it("ignores late authorization after session cancellation", async () => {
    const fake = fakeGoogle();
    const controller = new AbortController();
    const read = vi.fn();
    const result = chooseGoogleDriveFiles(config, fake.google, controller.signal, read);
    controller.abort();
    fake.client.callback({ access_token: "synthetic-token" });
    await expect(result).rejects.toMatchObject({ name: "AbortError" });
    expect(read).not.toHaveBeenCalled();
    expect(fake.visible).not.toHaveBeenCalled();
  });

  it("rejects malformed picker results without fetching a file", async () => {
    const fake = fakeGoogle();
    const read = vi.fn();
    const result = chooseGoogleDriveFiles(
      config,
      fake.google,
      new AbortController().signal,
      read,
    );
    fake.client.callback({ access_token: "synthetic-token" });
    fake.select({ action: "picked", docs: [{ id: "../bad" }] });
    await expect(result).rejects.toThrow("selection");
    expect(read).not.toHaveBeenCalled();
  });
  it("does not download a selection twice if the picker repeats its callback", async () => {
    const fake = fakeGoogle();
    let complete!: (value: { photos: File[]; text: string }) => void;
    const read = vi.fn(
      () =>
        new Promise<{ photos: File[]; text: string }>((resolve) => {
          complete = resolve;
        }),
    );
    const result = chooseGoogleDriveFiles(
      config,
      fake.google,
      new AbortController().signal,
      read,
    );
    fake.client.callback({ access_token: "synthetic-token" });
    const selection = {
      action: "picked",
      docs: [{ id: "file_1", name: "details.txt", mimeType: "text/plain" }],
    };
    fake.select(selection);
    fake.select(selection);
    expect(read).toHaveBeenCalledOnce();
    complete({ photos: [], text: "Make: Genesis" });
    await expect(result).resolves.toEqual({ photos: [], text: "Make: Genesis" });
  });
  it("requests explicit read-only access and passes only the selected folder", async () => {
    const fake = fakeGoogle();
    const read = vi.fn(async () => ({ groups: [], ignored: 0 }));
    const result = chooseGoogleDriveFolder(
      config,
      fake.google,
      new AbortController().signal,
      read,
    );
    expect(fake.getOptions()?.scope).toBe(
      "https://www.googleapis.com/auth/drive.readonly",
    );
    fake.client.callback({ access_token: "synthetic-token" });
    fake.select({
      action: "picked",
      docs: [
        { id: "folder_1", name: "Cars", mimeType: "application/vnd.google-apps.folder" },
      ],
    });
    await expect(result).resolves.toEqual({ groups: [], ignored: 0 });
    expect(read).toHaveBeenCalledWith(
      { id: "folder_1", name: "Cars", mimeType: "application/vnd.google-apps.folder" },
      "synthetic-token",
      expect.any(AbortSignal),
    );
  });
});
