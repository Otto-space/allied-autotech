"use client";

import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { SESSION_CHANGED } from "@/lib/api/client";
import type { GoogleDrivePickerConfig } from "@/lib/google-drive-picker-config";
import type { VehicleFolderGroup } from "@/lib/forms/vehicle-folder-groups";
import type { DriveIntake } from "@/lib/forms/google-drive-intake";
import {
  chooseGoogleDriveFiles,
  chooseGoogleDriveFolder,
  type GooglePickerRuntime,
} from "@/lib/forms/google-drive-picker";
import { loadGoogleDriveSdk } from "@/lib/forms/google-drive-sdk";

const ConfigContext = createContext<GoogleDrivePickerConfig | null>(null);

export function GoogleDriveConfigProvider({
  config,
  children,
}: {
  config: GoogleDrivePickerConfig | null;
  children: ReactNode;
}) {
  return <ConfigContext.Provider value={config}>{children}</ConfigContext.Provider>;
}

export function GoogleDriveImport({
  disabled,
  onBegin,
  onImported,
  onFoldersImported,
}: {
  disabled: boolean;
  onBegin: () => void;
  onImported: (value: DriveIntake) => void;
  onFoldersImported: (value: { groups: VehicleFolderGroup[]; ignored: number }) => void;
}) {
  const config = useContext(ConfigContext);
  const runtime = useRef<GooglePickerRuntime | null>(null);
  const operation = useRef<AbortController | null>(null);
  const active = useRef(true);
  const latest = useRef(onImported);
  const latestFolders = useRef(onFoldersImported);
  const [state, setState] = useState<"idle" | "loading" | "ready" | "selecting">("idle");
  const [message, setMessage] = useState("");
  useEffect(() => {
    latest.current = onImported;
  }, [onImported]);
  useEffect(() => {
    latestFolders.current = onFoldersImported;
  }, [onFoldersImported]);
  useEffect(() => {
    active.current = true;
    const discard = () => {
      operation.current?.abort();
      runtime.current = null;
      setState("idle");
      setMessage("");
    };
    window.addEventListener(SESSION_CHANGED, discard);
    return () => {
      active.current = false;
      operation.current?.abort();
      window.removeEventListener(SESSION_CHANGED, discard);
    };
  }, []);
  useEffect(() => {
    if (disabled) operation.current?.abort();
  }, [disabled]);

  async function prepare() {
    if (disabled || operation.current || !config) return;
    const controller = new AbortController();
    operation.current = controller;
    setMessage("");
    setState("loading");
    try {
      const loaded = await loadGoogleDriveSdk(controller.signal);
      if (active.current && !controller.signal.aborted) {
        runtime.current = loaded;
        setState("ready");
        setMessage("Google Drive is ready. Choose files to continue.");
      }
    } catch {
      if (active.current && !controller.signal.aborted) {
        setState("idle");
        setMessage(
          "Google Drive could not be loaded. Check your connection and try again.",
        );
      }
    } finally {
      if (operation.current === controller) {
        operation.current = null;
        if (active.current && controller.signal.aborted) setState("idle");
      }
    }
  }
  async function choose(mode: "files" | "folder") {
    if (disabled || operation.current || !config || !runtime.current) return;
    const controller = new AbortController();
    operation.current = controller;
    onBegin();
    setMessage("");
    setState("selecting");
    try {
      if (mode === "folder") {
        const result = await chooseGoogleDriveFolder(
          config,
          runtime.current,
          controller.signal,
        );
        if (active.current && !controller.signal.aborted) {
          if (result) latestFolders.current(result);
          else setMessage("No Google Drive folder was selected.");
        }
      } else {
        const result = await chooseGoogleDriveFiles(
          config,
          runtime.current,
          controller.signal,
        );
        if (active.current && !controller.signal.aborted) {
          if (result) latest.current(result);
          else setMessage("No Google Drive files were selected.");
        }
      }
    } catch {
      if (active.current && !controller.signal.aborted)
        setMessage(
          "The selected Drive files could not be imported. Check access and try again.",
        );
    } finally {
      if (operation.current === controller) {
        operation.current = null;
        if (active.current) setState(runtime.current ? "ready" : "idle");
      }
    }
  }
  if (!config)
    return (
      <p>
        Direct Google Drive selection is not configured. You can choose a synced folder on
        this device.
      </p>
    );
  const busy = state === "loading" || state === "selecting";
  return (
    <div className="vc-drive-import">
      <p>
        Choose up to 20 photos and one plain-text file from Google Drive. Selection
        replaces any photos previously chosen for this draft.
      </p>
      {state === "idle" || state === "loading" ? (
        <button
          type="button"
          className="button secondary"
          disabled={disabled || busy}
          onClick={() => void prepare()}
        >
          {state === "loading" ? "Loading Google Drive…" : "Connect to Google Drive"}
        </button>
      ) : (
        <button
          type="button"
          className="button secondary"
          disabled={disabled || busy}
          onClick={() => void choose("files")}
        >
          {state === "selecting"
            ? "Importing selected files…"
            : "Choose from Google Drive"}
        </button>
      )}
      {state !== "idle" && (
        <>
          <p>
            Folder import asks Google for read-only access to your Drive so it can list
            the folder you choose. Only that folder is read; up to 30 folders and 80 MiB
            at a time.
          </p>
          <button
            type="button"
            className="button secondary"
            disabled={disabled || busy || state !== "ready"}
            onClick={() => void choose("folder")}
          >
            Choose a Google Drive folder
          </button>
        </>
      )}
      {busy && (
        <button
          type="button"
          className="button secondary"
          onClick={() => {
            operation.current?.abort();
            operation.current = null;
            setState(runtime.current ? "ready" : "idle");
            setMessage("Google Drive selection cancelled.");
          }}
        >
          Cancel Drive selection
        </button>
      )}
      {message && <p role="status">{message}</p>}
    </div>
  );
}
