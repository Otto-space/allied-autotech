"use client";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { z } from "zod";
import { apiRequest, ApiError, SESSION_CHANGED } from "@/lib/api/client";
import {
  prepareVehicleAsset,
  validateAssetFile,
  type PreparedAsset,
} from "@/lib/api/vehicle-assets";
import { createPhotoBatchExecutor } from "@/lib/admin/vehicle-photo-batch";
import { useAssetStorageHosts } from "./asset-storage-context";
import { draftIdentity } from "@/lib/forms/drafts";
import { takeVehiclePhotos } from "@/lib/forms/vehicle-photo-handoff";
import queueStyles from "./vehicle-photo-queue.module.css";
import type { RequestBody } from "@/lib/api/contracts";
import type { StaffVehicle } from "@/lib/api/staff-vehicle-schemas";
import { PublicMedia } from "./public-media";
import { VehicleAttachmentForm } from "./vehicle-attachment-form";
import { Feedback } from "./feedback";
import type { MutationProposal } from "./mutation-review";
import { CarFront } from "lucide-react";
type Photo = StaffVehicle["images"][number];
const receipt = z.object({ version: z.number().int() });
export function StockImageGallery({
  vehicle,
  disabled,
  onReview,
  onVersion,
}: {
  vehicle: StaffVehicle;
  disabled: boolean;
  onReview: (proposal: MutationProposal) => void;
  onVersion: (version: number) => void;
}) {
  const gallery = useRef<HTMLElement>(null);
  const uploadPanel = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    function showPhotos() {
      if (window.location.hash !== "#vehicle-photos") return;
      if (uploadPanel.current) uploadPanel.current.open = true;
      gallery.current?.focus({ preventScroll: true });
      gallery.current?.scrollIntoView({ block: "start" });
    }
    showPhotos();
    window.addEventListener("hashchange", showPhotos);
    return () => window.removeEventListener("hashchange", showPhotos);
  }, [vehicle.id]);
  const [editor, setEditor] = useState<{
    kind: "edit" | "replace";
    photo: Photo;
    version: number;
  } | null>(null);
  const [queuedCount, setQueuedCount] = useState(0);
  const constrained =
    vehicle.images.length === 1 &&
    vehicle.listings.some(
      (listing) => listing.status === "AVAILABLE" || listing.status === "RESERVED",
    );
  const stale = editor !== null && editor.version !== vehicle.version;
  function saved(version: number) {
    onVersion(version);
    setEditor(null);
  }
  function remove(photo: Photo) {
    if (disabled || constrained) return;
    const body: RequestBody<"/staff/vehicles/{vehicleId}/images/{imageId}", "delete"> = {
      expectedVersion: vehicle.version,
    };
    let savedVersion: number | undefined;
    onReview({
      stockChange: { kind: "photo", id: photo.id, expectedVersion: vehicle.version },
      onConfirmed: () => {
        if (savedVersion !== undefined) saved(savedVersion);
      },
      title: "Remove this vehicle photo?",
      description:
        "The photo will disappear from every listing for this vehicle. Removing the primary photo selects the first remaining photo. Owned files are queued for cleanup; external files stay with their host.",
      facts: [{ label: "Photo", value: photo.altText ?? "No description" }],
      retryAfterRejection: false,
      submit: async () => {
        const result = await apiRequest(
          `/staff/vehicles/${vehicle.id}/images/${photo.id}`,
          { method: "DELETE", csrf: true, body },
        );
        savedVersion = receipt.parse(result.data).version;
        return result;
      },
    });
  }
  return (
    <section
      id="vehicle-photos"
      ref={gallery}
      tabIndex={-1}
      className="detail-section"
      aria-labelledby="vehicle-photos-heading"
    >
      <h2 id="vehicle-photos-heading">Vehicle photos</h2>
      <p>
        Photos are shared across this vehicle’s available listings. Upload approved public
        images only. Up to 20 photos; lower display orders appear first.
      </p>
      {constrained && (
        <p className="notice">
          Keep at least one photo while a listing is available or reserved. You can safely
          replace this photo.
        </p>
      )}
      {!vehicle.images.length && <p>No photos have been attached.</p>}
      <div className="record-grid">
        {vehicle.images.map((photo, index) => (
          <article
            className="vehicle-photo"
            key={photo.id}
            aria-label={`Vehicle photo ${index + 1}`}
          >
            <h3>
              Photo {index + 1}
              {photo.isPrimary ? " · Primary photo" : ""}
            </h3>
            <PublicMedia
              key={photo.url}
              src={photo.url}
              alt={photo.altText ?? `${vehicle.make} ${vehicle.model}`}
              stockPreview
              fallbackIcon={<CarFront size={32} strokeWidth={1.5} />}
            />
            <p>{photo.altText ?? "No photo description recorded"}</p>
            <p className="muted">Display order: {photo.sortOrder}</p>
            <div className="actions">
              <button
                className="button secondary"
                disabled={disabled || !!editor || queuedCount > 0}
                onClick={() =>
                  setEditor({ kind: "edit", photo, version: vehicle.version })
                }
              >
                Edit photo {index + 1}
              </button>
              <button
                className="button secondary"
                disabled={disabled || !!editor || queuedCount > 0}
                onClick={() =>
                  setEditor({ kind: "replace", photo, version: vehicle.version })
                }
              >
                Replace photo {index + 1}
              </button>
              <button
                className="button secondary"
                disabled={disabled || !!editor || constrained || queuedCount > 0}
                onClick={() => remove(photo)}
              >
                Remove photo {index + 1}
              </button>
            </div>
          </article>
        ))}
      </div>
      {editor && (
        <section className="detail-section" aria-labelledby="stock-photo-editor">
          <h3 id="stock-photo-editor">
            {editor.kind === "edit" ? "Edit vehicle photo" : "Replace vehicle photo"}
          </h3>
          {stale && (
            <p className="notice" role="alert">
              The stock record changed. Your draft is still shown. Cancel and review the
              latest photo before making another change.
            </p>
          )}
          {editor.kind === "edit" ? (
            <PhotoEditor
              key={editor.photo.id}
              vehicleId={vehicle.id}
              photo={editor.photo}
              version={editor.version}
              disabled={disabled || stale}
              onReview={onReview}
              onVersion={saved}
            />
          ) : (
            <>
              <p>
                The current photo stays in place until the new image is verified.
                Replacement also works when the gallery is full.
              </p>
              <VehicleAttachmentForm
                key={editor.photo.id}
                vehicleId={vehicle.id}
                kind="IMAGE"
                expectedVersion={editor.version}
                replacement={editor.photo}
                disabled={disabled || stale}
                onReview={onReview}
                onVersion={saved}
              />
            </>
          )}
          <button
            className="button secondary"
            disabled={disabled}
            onClick={() => setEditor(null)}
          >
            Cancel photo {editor.kind === "edit" ? "edit" : "replacement"}
          </button>
        </section>
      )}
      {!editor &&
        (vehicle.images.length >= 20 ? (
          <p className="notice">
            The gallery is full. Replace an existing photo or remove one before adding
            another.
          </p>
        ) : (
          <>
            <VehiclePhotoQueue
              vehicle={vehicle}
              disabled={disabled}
              onReview={onReview}
              onVersion={saved}
              onQueueChange={setQueuedCount}
            />
            <details ref={uploadPanel}>
              <summary>Add a vehicle photo</summary>
              <VehicleAttachmentForm
                key={`image-${vehicle.version}`}
                vehicleId={vehicle.id}
                kind="IMAGE"
                expectedVersion={vehicle.version}
                disabled={disabled || queuedCount > 0}
                onReview={onReview}
                onVersion={saved}
              />
            </details>
          </>
        ))}
    </section>
  );
}
type QueuedPhoto = {
  id: string;
  file: File;
  description: string;
  order: string;
  primary: boolean;
  prepared?: PreparedAsset;
};

const selectedPhotoName = (file: File) => file.webkitRelativePath || file.name;
const subscribeFolderSupport = () => () => {};
const folderSupport = () =>
  typeof HTMLInputElement !== "undefined" &&
  "webkitdirectory" in HTMLInputElement.prototype;
const serverFolderSupport = () => false;

function QueuedPhotoPreview({ file }: { file: File }) {
  const image = useRef<HTMLImageElement>(null);
  useEffect(() => {
    const target = image.current;
    if (!target) return;
    const url = URL.createObjectURL(file);
    target.src = url;
    return () => {
      target.removeAttribute("src");
      URL.revokeObjectURL(url);
    };
  }, [file]);
  return (
    // A local object URL is used only to preview the selected file.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      ref={image}
      alt={`Selected photo: ${selectedPhotoName(file)}`}
      width={120}
      height={90}
      style={{ objectFit: "contain" }}
    />
  );
}
function VehiclePhotoQueue({
  vehicle,
  disabled,
  onReview,
  onVersion,
  onQueueChange,
}: {
  vehicle: StaffVehicle;
  disabled: boolean;
  onReview: (proposal: MutationProposal) => void;
  onVersion: (version: number) => void;
  onQueueChange: (count: number) => void;
}) {
  const [queue, setQueue] = useState<QueuedPhoto[]>([]);
  const [preparing, setPreparing] = useState(false);
  const [progress, setProgress] = useState("");
  const [error, setError] = useState<string>();
  const [folderNotice, setFolderNotice] = useState("");
  const chooser = useRef<HTMLInputElement>(null);
  const folderChooser = useRef<HTMLInputElement>(null);
  const queuePanel = useRef<HTMLDetailsElement>(null);
  const canChooseFolder = useSyncExternalStore(
    subscribeFolderSupport,
    folderSupport,
    serverFolderSupport,
  );
  useEffect(() => {
    if (folderChooser.current) folderChooser.current.webkitdirectory = true;
  }, [canChooseFolder]);
  const active = useRef(true);
  const preparation = useRef<AbortController | null>(null);
  const hosts = useAssetStorageHosts();
  useEffect(() => {
    onQueueChange(queue.length);
    return () => onQueueChange(0);
  }, [queue.length, onQueueChange]);
  useEffect(() => {
    active.current = true;
    const discard = () => {
      preparation.current?.abort();
      setQueue([]);
      setPreparing(false);
      setProgress("");
      setError(undefined);
      setFolderNotice("");
    };
    window.addEventListener(SESSION_CHANGED, discard);
    return () => {
      active.current = false;
      preparation.current?.abort();
      window.removeEventListener(SESSION_CHANGED, discard);
    };
  }, []);
  useEffect(() => {
    if (disabled) return;
    const owner = draftIdentity();
    if (!owner) return;
    const files = takeVehiclePhotos(owner, vehicle.id);
    if (!files.length) return;
    queueMicrotask(() => {
      if (!active.current || draftIdentity() !== owner) return;
      setQueue((previous) => [
        ...previous,
        ...files.map((file, index) => ({
          id: crypto.randomUUID(),
          file,
          description: "",
          order: String(Math.min(10000, vehicle.images.length + previous.length + index)),
          primary: false,
        })),
      ]);
      setFolderNotice(
        "Photos selected during creation are ready to review. They have not been uploaded.",
      );
      if (queuePanel.current) queuePanel.current.open = true;
    });
  }, [disabled, vehicle.id, vehicle.images.length]);
  const capacity = Math.max(0, 20 - vehicle.images.length);
  const locked = disabled || preparing;
  function select(selected: File[], source: "files" | "folder" = "files") {
    setError(undefined);
    setFolderNotice("");
    if (!selected.length || locked) return;
    const files =
      source === "folder"
        ? selected.filter((file) =>
            ["image/jpeg", "image/png", "image/webp"].includes(file.type),
          )
        : selected;
    const skipped = selected.length - files.length;
    if (!files.length) {
      setError("No JPEG, PNG or WebP photos were found in this folder.");
      return;
    }
    if (files.length + queue.length > capacity) {
      setError(
        `Choose at most ${Math.max(0, capacity - queue.length)} more photos for this vehicle.`,
      );
      return;
    }
    try {
      files.forEach((file) => validateAssetFile(file, "IMAGE"));
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Choose supported photos.");
      return;
    }
    const fingerprint = (file: File) =>
      `${selectedPhotoName(file)}\0${file.size}\0${file.lastModified}`;
    const seen = new Set(queue.map(({ file }) => fingerprint(file)));
    if (
      files.some((file) => {
        const id = fingerprint(file);
        if (seen.has(id)) return true;
        seen.add(id);
        return false;
      })
    ) {
      setError("A selected file is already in the queue. No files were added.");
      return;
    }
    if (skipped)
      setFolderNotice(
        `${skipped} unsupported ${skipped === 1 ? "file was" : "files were"} skipped. Review the photos before preparing them.`,
      );
    setQueue((previous) => [
      ...previous,
      ...files.map((file, index) => ({
        id: crypto.randomUUID(),
        file,
        description: "",
        order: String(Math.min(10000, vehicle.images.length + previous.length + index)),
        primary: false,
      })),
    ]);
  }
  function update(id: string, fields: Partial<QueuedPhoto>) {
    setQueue((previous) =>
      previous.map((item) => (item.id === id ? { ...item, ...fields } : item)),
    );
  }
  async function prepareAll() {
    if (locked || !hosts.length || !queue.length || queue.length > capacity) return;
    const controller = new AbortController();
    preparation.current = controller;
    setPreparing(true);
    setError(undefined);
    try {
      for (let index = 0; index < queue.length; index++) {
        const item = queue[index];
        if (item.prepared && item.prepared.expiresAt > Date.now()) continue;
        setProgress(
          `Preparing ${index + 1} of ${queue.length}: ${selectedPhotoName(item.file)}`,
        );
        const prepared = await prepareVehicleAsset({
          file: item.file,
          hosts,
          vehicleId: vehicle.id,
          kind: "IMAGE",
          signal: controller.signal,
          onProgress: (percentage) => {
            if (active.current && !controller.signal.aborted)
              setProgress(`Uploading ${index + 1} of ${queue.length}: ${percentage}%`);
          },
        });
        controller.signal.throwIfAborted();
        if (active.current) update(item.id, { prepared });
      }
      if (active.current && !controller.signal.aborted)
        setProgress("Photos prepared. Review the details before attaching them.");
    } catch (failure) {
      if (active.current && !controller.signal.aborted)
        setError(
          failure instanceof Error
            ? failure.message
            : "A photo could not be prepared. Retry to continue.",
        );
      else if (active.current)
        setProgress(
          "Preparation cancelled. Already prepared photos remain in the queue.",
        );
    } finally {
      if (preparation.current === controller) {
        preparation.current = null;
        if (active.current) setPreparing(false);
      }
    }
  }
  function reviewBatch() {
    if (locked || !queue.length || queue.length > capacity) return;
    if (queue.some((item) => !item.prepared || item.prepared.expiresAt <= Date.now())) {
      setError(
        "Prepare all photos again before reviewing; one or more upload authorisations are missing or expired.",
      );
      return;
    }
    if (
      queue.some(
        (item) =>
          !/^\d{1,5}$/.test(item.order) ||
          Number(item.order) > 10000 ||
          item.description.trim().length > 240,
      )
    ) {
      setError("Check each description and display order. Use an order from 0 to 10000.");
      return;
    }
    const executor = createPhotoBatchExecutor(
      vehicle.version,
      queue.map((item) => ({
        assetToken: item.prepared!.token,
        altText: item.description.trim() || null,
        sortOrder: Number(item.order),
        isPrimary: item.primary,
      })),
      (body, signal) =>
        apiRequest(`/staff/vehicles/${vehicle.id}/images`, {
          method: "POST",
          csrf: true,
          body,
          signal,
        }),
    );
    const finalVersion = vehicle.version + queue.length;
    setError(undefined);
    onReview({
      stockChange: {
        kind: "photo",
        expectedVersion: vehicle.version,
        photoCount: queue.length,
      },
      title: `Attach ${queue.length} vehicle ${queue.length === 1 ? "photo" : "photos"}?`,
      description:
        "These photos may appear on every available listing for this vehicle. Each attachment is checked in order. If the batch stops, retry the same request or reconcile the gallery before making further changes.",
      facts: queue.map((item, index) => ({
        label: `Photo ${index + 1}`,
        value: `${selectedPhotoName(item.file)} · ${item.description.trim() || "No description"} · Order ${item.order}${item.primary ? " · Primary photo" : ""}`,
      })),
      retrySafely: true,
      retryAfterRejection: false,
      submit: async (signal) => {
        try {
          return await executor.execute(signal);
        } catch (failure) {
          if (
            executor.confirmedCount === 0 &&
            failure instanceof ApiError &&
            [400, 409, 413, 415, 422].includes(failure.status)
          ) {
            setQueue((previous) =>
              previous.map((item) => ({ ...item, prepared: undefined })),
            );
            setProgress("Preparation must be repeated before reviewing again.");
          }
          throw failure;
        }
      },
      onUncertain: () =>
        setError(
          `The batch stopped after ${executor.confirmedCount} confirmed photos. Retry in the review or refresh and reconcile the gallery.`,
        ),
      onConfirmed: () => {
        setQueue([]);
        setProgress("");
        onVersion(finalVersion);
        requestAnimationFrame(() => chooser.current?.focus());
      },
    });
  }
  return (
    <details ref={queuePanel} className={queueStyles.queue} data-no-draft>
      <summary>Add several vehicle photos</summary>
      <p>
        Select photos together, describe each one, prepare them, then review and attach
        the batch. Choosing a primary photo replaces the current primary selection.
      </p>
      <label htmlFor="vehicle-photo-queue">Choose vehicle photos</label>
      <input
        ref={chooser}
        id="vehicle-photo-queue"
        type="file"
        accept="image/jpeg,image/png,image/webp"
        multiple
        disabled={locked || queue.length >= capacity}
        onChange={(event) => {
          const files = Array.from(event.currentTarget.files ?? []);
          event.currentTarget.value = "";
          select(files);
        }}
      />
      {canChooseFolder ? (
        <>
          <label htmlFor="vehicle-photo-folder">Choose a photo folder</label>
          <input
            ref={folderChooser}
            id="vehicle-photo-folder"
            type="file"
            multiple
            disabled={locked || queue.length >= capacity}
            onChange={(event) => {
              const files = Array.from(event.currentTarget.files ?? []);
              event.currentTarget.value = "";
              select(files, "folder");
            }}
          />
          <p>
            Choose a folder on this device, including a synced Drive folder. Unsupported
            files are skipped; nothing is uploaded until you prepare the photos.
          </p>
        </>
      ) : (
        <p>
          Folder selection is unavailable in this browser. Choose multiple photo files
          above instead.
        </p>
      )}
      {folderNotice && <p role="status">{folderNotice}</p>}
      {!hosts.length && (
        <p className="notice">Photo uploads are unavailable. Contact an administrator.</p>
      )}
      {error && <p role="alert">{error}</p>}
      {queue.length > 0 && (
        <>
          <p role="status">
            {queue.length} {queue.length === 1 ? "photo" : "photos"} waiting. Finish or
            remove the queue before editing other photos.
          </p>
          {progress && <p role="status">{progress}</p>}
          <ol className={queueStyles.list} aria-label="Photos waiting to be attached">
            {queue.map((photo, index) => (
              <li key={photo.id}>
                <QueuedPhotoPreview file={photo.file} />
                <strong>{selectedPhotoName(photo.file)}</strong>
                <label htmlFor={`queue-description-${photo.id}`}>
                  Description for {selectedPhotoName(photo.file)}
                </label>
                <input
                  id={`queue-description-${photo.id}`}
                  value={photo.description}
                  maxLength={240}
                  disabled={locked}
                  onChange={(event) =>
                    update(photo.id, { description: event.target.value })
                  }
                />
                <label htmlFor={`queue-order-${photo.id}`}>
                  Display order for {selectedPhotoName(photo.file)}
                </label>
                <input
                  id={`queue-order-${photo.id}`}
                  inputMode="numeric"
                  maxLength={5}
                  value={photo.order}
                  disabled={locked}
                  onChange={(event) => update(photo.id, { order: event.target.value })}
                />
                <label className={queueStyles.primary}>
                  <input
                    type="radio"
                    name="queue-primary"
                    checked={photo.primary}
                    disabled={locked}
                    onChange={() =>
                      setQueue((previous) =>
                        previous.map((item) => ({
                          ...item,
                          primary: item.id === photo.id,
                        })),
                      )
                    }
                  />
                  Use {selectedPhotoName(photo.file)} as primary
                </label>
                <span>
                  {photo.prepared
                    ? "Prepared (expiry checked at review)"
                    : "Not prepared"}
                </span>
                <button
                  type="button"
                  disabled={locked}
                  aria-label={`Remove ${selectedPhotoName(photo.file)} from photo queue`}
                  onClick={() =>
                    setQueue((previous) =>
                      previous.filter((item) => item.id !== photo.id),
                    )
                  }
                >
                  Remove
                </button>
                {index > 0 && (
                  <button
                    type="button"
                    disabled={locked}
                    aria-label={`Move ${selectedPhotoName(photo.file)} earlier`}
                    onClick={() =>
                      setQueue((previous) => {
                        const next = [...previous];
                        const prior = next[index - 1];
                        const current = next[index];
                        next[index - 1] = { ...current, order: prior.order };
                        next[index] = { ...prior, order: current.order };
                        return next;
                      })
                    }
                  >
                    Move earlier
                  </button>
                )}
              </li>
            ))}
          </ol>
          <button
            type="button"
            disabled={locked}
            onClick={() =>
              setQueue((previous) =>
                previous.map((item) => ({ ...item, primary: false })),
              )
            }
          >
            Keep current primary photo
          </button>
          {queue.length > capacity && (
            <p role="alert">
              The gallery changed. Remove queued photos until the queue fits the remaining
              space.
            </p>
          )}
          <button
            type="button"
            disabled={locked || !hosts.length || queue.length > capacity}
            onClick={() => void prepareAll()}
          >
            Prepare photos
          </button>
          {preparing && (
            <button type="button" onClick={() => preparation.current?.abort()}>
              Cancel preparation
            </button>
          )}
          <button
            type="button"
            disabled={locked || queue.length > capacity}
            onClick={reviewBatch}
          >
            Review all photos
          </button>
        </>
      )}
    </details>
  );
}
function PhotoEditor({
  vehicleId,
  photo,
  version,
  disabled,
  onReview,
  onVersion,
}: {
  vehicleId: string;
  photo: Photo;
  version: number;
  disabled: boolean;
  onReview: (proposal: MutationProposal) => void;
  onVersion: (version: number) => void;
}) {
  const [alt, setAlt] = useState(photo.altText ?? "");
  const [order, setOrder] = useState(String(photo.sortOrder));
  const [primary, setPrimary] = useState(photo.isPrimary);
  const [error, setError] = useState<string>();
  return (
    <form
      data-draft-key={JSON.stringify(["stock-image-gallery:1", photo?.id, vehicleId])}
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (disabled) return;
        if (
          !/^\d{1,5}$/.test(order) ||
          Number(order) > 10000 ||
          alt.trim().length > 240
        ) {
          setError(
            "Use a display order from 0 to 10000 and a description of up to 240 characters.",
          );
          return;
        }
        setError(undefined);
        const body: RequestBody<"/staff/vehicles/{vehicleId}/images/{imageId}", "patch"> =
          {
            expectedVersion: version,
            altText: alt.trim() || null,
            sortOrder: Number(order),
            isPrimary: primary,
          };
        let savedVersion: number | undefined;
        onReview({
          stockChange: { kind: "photo", id: photo.id, expectedVersion: version },
          onConfirmed: () => {
            if (savedVersion !== undefined) onVersion(savedVersion);
          },
          title: "Update this vehicle photo?",
          description:
            "Description, ordering and primary selection apply to all listings for this vehicle.",
          facts: [
            { label: "Description", value: alt.trim() || "No description" },
            { label: "Display order", value: order },
            { label: "Primary photo", value: primary ? "Yes" : "No" },
          ],
          retryAfterRejection: false,
          submit: async () => {
            const result = await apiRequest(
              `/staff/vehicles/${vehicleId}/images/${photo.id}`,
              { method: "PATCH", csrf: true, body },
            );
            savedVersion = receipt.parse(result.data).version;
            return result;
          },
        });
      }}
    >
      <Feedback message={error} />
      <fieldset className="handover-fields" disabled={disabled}>
        <div className="field">
          <label htmlFor="stock-photo-alt">Photo description (optional)</label>
          <input
            id="stock-photo-alt"
            value={alt}
            maxLength={240}
            onChange={(event) => setAlt(event.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="stock-photo-order">Photo display order</label>
          <input
            id="stock-photo-order"
            value={order}
            inputMode="numeric"
            maxLength={5}
            onChange={(event) => setOrder(event.target.value)}
          />
        </div>
        <label className="checkbox">
          <input
            type="checkbox"
            checked={primary}
            onChange={(event) => setPrimary(event.target.checked)}
          />
          Use as the primary photo
        </label>
        <button className="button">Review photo changes</button>
      </fieldset>
    </form>
  );
}
