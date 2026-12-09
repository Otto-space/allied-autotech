"use client";
import { useEffect, useRef, useState } from "react";
import { z } from "zod";
import { apiRequest, SESSION_CHANGED } from "@/lib/api/client";
import { prepareGarageImage, validateGarageImage } from "@/lib/api/garage-media";
import type { PreparedUpload } from "@/lib/api/signed-upload";
import { createPhotoBatchExecutor } from "@/lib/admin/vehicle-photo-batch";
import { draftIdentity } from "@/lib/forms/drafts";
import { useAssetStorageHosts } from "./asset-storage-context";
import { GaragePhotoReview, type PhotoProposal } from "./garage-photo-review";
import styles from "./vehicle-photo-queue.module.css";

type Entry = { id: string; file: File; prepared?: PreparedUpload };
export function GarageBulkPhotoQueue({
  vehicleId,
  version,
  count,
  nextOrder,
  disabled,
  onQueueChange,
  onSaved,
  onReconcile,
}: {
  vehicleId: string;
  version: number;
  count: number;
  nextOrder: number;
  disabled: boolean;
  onQueueChange: (count: number) => void;
  onSaved: (version: number) => void;
  onReconcile: () => void;
}) {
  const hosts = useAssetStorageHosts(),
    [queue, setQueue] = useState<Entry[]>([]),
    [baseVersion, setBaseVersion] = useState<number | null>(null),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState(""),
    [proposal, setProposal] = useState<PhotoProposal | null>(null);
  const active = useRef(true),
    operation = useRef<AbortController | null>(null),
    identity = useRef<string | null>(null);
  useEffect(() => {
    onQueueChange(queue.length);
    return () => onQueueChange(0);
  }, [queue.length, onQueueChange]);
  useEffect(() => {
    active.current = true;
    const clear = () => {
      operation.current?.abort();
      operation.current = null;
      identity.current = null;
      setQueue([]);
      setBaseVersion(null);
      setProposal(null);
      setBusy(false);
      setNotice("");
    };
    window.addEventListener(SESSION_CHANGED, clear);
    return () => {
      active.current = false;
      operation.current?.abort();
      window.removeEventListener(SESSION_CHANGED, clear);
    };
  }, []);
  useEffect(() => {
    if (disabled) operation.current?.abort();
  }, [disabled]);
  const stale = baseVersion !== null && baseVersion !== version;
  const locked = disabled || busy || !!proposal;
  function select(files: File[]) {
    setNotice("");
    if (!files.length || locked) return;
    const owner = draftIdentity();
    if (!owner || (identity.current && identity.current !== owner)) {
      setNotice("Your session changed. Select the photos again.");
      return;
    }
    if (stale || files.length + queue.length + count > 12) {
      setNotice(
        stale
          ? "Your gallery changed. Remove the selected photos and start again."
          : `Choose no more than ${Math.max(0, 12 - count - queue.length)} more photos.`,
      );
      return;
    }
    try {
      files.forEach(validateGarageImage);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Choose supported images.");
      return;
    }
    const key = (file: File) => `${file.name}\0${file.size}\0${file.lastModified}`;
    const seen = new Set(queue.map((item) => key(item.file)));
    if (
      files.some((file) => {
        const value = key(file);
        if (seen.has(value)) return true;
        seen.add(value);
        return false;
      })
    ) {
      setNotice("A selected photo is already in the queue. No new photos were added.");
      return;
    }
    identity.current = owner;
    setBaseVersion(version);
    setQueue((current) => [
      ...current,
      ...files.map((file) => ({ id: crypto.randomUUID(), file })),
    ]);
  }
  async function prepare() {
    if (
      locked ||
      stale ||
      !queue.length ||
      !hosts.length ||
      identity.current !== draftIdentity()
    )
      return;
    const controller = new AbortController();
    operation.current = controller;
    setBusy(true);
    setNotice("");
    try {
      for (let index = 0; index < queue.length; index++) {
        const entry = queue[index]!;
        if (entry.prepared && entry.prepared.expiresAt > Date.now()) continue;
        setNotice(`Preparing ${index + 1} of ${queue.length}: ${entry.file.name}`);
        const prepared = await prepareGarageImage(vehicleId, {
          file: entry.file,
          hosts,
          signal: controller.signal,
          onProgress: (percent) => {
            if (active.current && !controller.signal.aborted)
              setNotice(`Uploading ${index + 1} of ${queue.length}: ${percent}%`);
          },
        });
        controller.signal.throwIfAborted();
        if (identity.current !== draftIdentity())
          throw new Error("Your session changed.");
        if (active.current)
          setQueue((current) =>
            current.map((item) => (item.id === entry.id ? { ...item, prepared } : item)),
          );
      }
      if (active.current && !controller.signal.aborted)
        setNotice("Photos prepared. Review before adding them to your private garage.");
    } catch (error) {
      if (active.current && !controller.signal.aborted)
        setNotice(
          error instanceof Error
            ? error.message
            : "A photo could not be prepared. Retry to continue.",
        );
    } finally {
      if (operation.current === controller) {
        operation.current = null;
        if (active.current) setBusy(false);
      }
    }
  }
  function review() {
    if (locked || stale || !queue.length || identity.current !== draftIdentity()) return;
    if (
      queue.some((entry) => !entry.prepared || entry.prepared.expiresAt <= Date.now())
    ) {
      setNotice("Prepare all selected photos before reviewing.");
      return;
    }
    const owner = identity.current,
      controller = new AbortController();
    operation.current = controller;
    const executor = createPhotoBatchExecutor(
      version,
      queue.map((entry, index) => ({
        assetToken: entry.prepared!.token,
        altText: null,
        sortOrder: Math.min(10000, nextOrder + index),
        isPrimary: false,
      })),
      async (body, signal) => {
        if (!owner || owner !== draftIdentity()) throw new Error("Your session changed.");
        return apiRequest(`/customers/vehicles/${vehicleId}/images`, {
          method: "POST",
          csrf: true,
          body,
          signal,
        });
      },
    );
    setProposal({
      title: `Add ${queue.length} ${queue.length === 1 ? "photo" : "photos"} to your garage?`,
      description:
        "These photos are private. They are added one at a time. If a request is interrupted, retry it or refresh your gallery to reconcile the result.",
      facts: queue.map((entry, index) => ({
        label: `Photo ${index + 1}`,
        value: entry.file.name,
      })),
      retrySafely: true,
      submit: async () => {
        const result = await executor.execute(controller.signal);
        return z
          .object({ data: z.object({ version: z.number().int().nonnegative() }) })
          .parse(result).data.version;
      },
    });
  }
  function discard() {
    operation.current?.abort();
    operation.current = null;
    identity.current = null;
    setQueue([]);
    setBaseVersion(null);
    setProposal(null);
  }
  return (
    <section className={styles.queue} aria-labelledby="garage-bulk-photos">
      <h3 id="garage-bulk-photos">Add several photos</h3>
      <p>
        Choose up to {Math.max(0, 12 - count)} photos. They stay private and are only
        added after review.
      </p>
      <label htmlFor="garage-bulk-input">Choose vehicle photos</label>
      <input
        id="garage-bulk-input"
        type="file"
        accept="image/jpeg,image/png,image/webp"
        multiple
        disabled={locked || stale || queue.length + count >= 12}
        onChange={(event) => {
          const files = Array.from(event.currentTarget.files ?? []);
          event.currentTarget.value = "";
          select(files);
        }}
      />
      {stale && (
        <p role="alert">
          Your gallery changed. Remove the selected photos and start again.
        </p>
      )}
      {queue.length > 0 && (
        <>
          <ul aria-label="Selected garage photos">
            {queue.map((entry) => (
              <li key={entry.id}>
                {entry.file.name}{" "}
                {entry.prepared ? "· Prepared (subject to expiry)" : "· Not prepared"}{" "}
                <button
                  type="button"
                  className="button secondary"
                  disabled={locked}
                  onClick={() => {
                    if (queue.length === 1) {
                      identity.current = null;
                      setBaseVersion(null);
                    }
                    setQueue((current) => current.filter((item) => item.id !== entry.id));
                  }}
                  aria-label={`Remove ${entry.file.name} from selection`}
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
          <button
            type="button"
            className="button secondary"
            disabled={locked || stale || !hosts.length}
            onClick={() => void prepare()}
          >
            Prepare selected photos
          </button>
          <button
            type="button"
            className="button"
            disabled={locked || stale}
            onClick={review}
          >
            Review selected photos
          </button>
          <button
            type="button"
            className="button secondary"
            disabled={locked}
            onClick={discard}
          >
            Clear selected photos
          </button>
        </>
      )}
      {busy && (
        <button
          type="button"
          className="button secondary"
          onClick={() => {
            operation.current?.abort();
            setNotice("Preparation cancelled. Already prepared photos remain selected.");
          }}
        >
          Cancel preparation
        </button>
      )}
      {!hosts.length && <p>Photo uploads are unavailable. Contact customer care.</p>}
      {notice && <p role="status">{notice}</p>}
      {proposal && (
        <GaragePhotoReview
          proposal={proposal}
          onClose={(attempted) => {
            setProposal(null);
            if (attempted) {
              discard();
              onReconcile();
            } else {
              operation.current?.abort();
              operation.current = null;
            }
          }}
          onSuccess={(saved) => {
            discard();
            onSaved(saved);
          }}
        />
      )}
    </section>
  );
}
