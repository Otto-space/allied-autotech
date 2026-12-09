"use client";

import { useEffect, useRef, useState } from "react";
import { z } from "zod";
import { apiRequest, SESSION_CHANGED } from "@/lib/api/client";
import { fetchVehicleIntakePhoto } from "@/lib/api/vehicle-intake-photo";
import { draftIdentity } from "@/lib/forms/drafts";

const itemSchema = z.object({
  id: z.string().uuid(),
  kind: z.enum(["text", "image", "unsupported"]),
  receivedAt: z.string().datetime(),
});
const listSchema = z.object({
  items: z.array(itemSchema).max(50),
  nextCursor: z.string().uuid().optional(),
});
const detailSchema = itemSchema.extend({
  content: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("text"), text: z.string().max(16384) }),
    z.object({ kind: z.literal("image"), caption: z.string().max(16384).optional() }),
    z.object({ kind: z.literal("unsupported"), messageType: z.string().max(80) }),
  ]),
});
type Item = z.infer<typeof itemSchema>;
type Detail = z.infer<typeof detailSchema>;

export function VehicleIntakeInbox({
  owner,
  role,
  disabled,
  onUseText,
  onUsePhotos,
}: {
  owner: string;
  role: string;
  disabled: boolean;
  onUseText: (text: string) => void;
  onUsePhotos: (photos: { id: string; file: File }[]) => {
    added: string[];
    duplicates: string[];
    full: string[];
  };
}) {
  const [items, setItems] = useState<Item[] | null>(null);
  const [nextCursor, setNextCursor] = useState<string>();
  const [selected, setSelected] = useState<Detail | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [photoIds, setPhotoIds] = useState<string[]>([]);
  const [detailIds, setDetailIds] = useState<string[]>([]);
  const [combinedText, setCombinedText] = useState<string | null>(null);
  const operation = useRef<AbortController | null>(null);
  const active = useRef(true);
  const latestPhotoHandler = useRef(onUsePhotos);
  useEffect(() => {
    latestPhotoHandler.current = onUsePhotos;
  }, [onUsePhotos]);
  useEffect(() => {
    active.current = true;
    const clear = () => {
      operation.current?.abort();
      operation.current = null;
      setItems(null);
      setSelected(null);
      setPhotoIds([]);
      setDetailIds([]);
      setCombinedText(null);
      setNextCursor(undefined);
      setNotice("");
      setBusy(false);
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
  const valid = (controller: AbortController) =>
    active.current &&
    !controller.signal.aborted &&
    draftIdentity() === `${owner}:${role}`;
  async function load(cursor?: string) {
    if (disabled || operation.current) return;
    const controller = new AbortController();
    operation.current = controller;
    setBusy(true);
    setNotice("");
    setSelected(null);
    try {
      const path = `/staff/vehicles/intake/messages?limit=20${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`;
      const data = listSchema.parse(
        (await apiRequest<unknown>(path, { signal: controller.signal })).data,
      );
      if (!valid(controller)) return;
      setItems((previous) =>
        cursor
          ? [
              ...(previous ?? []),
              ...data.items.filter(
                (item) => !previous?.some((existing) => existing.id === item.id),
              ),
            ]
          : data.items,
      );
      if (!cursor) {
        setPhotoIds([]);
        setDetailIds([]);
        setCombinedText(null);
      }
      setNextCursor(data.nextCursor);
    } catch {
      if (valid(controller))
        setNotice("Messages could not be loaded. Check your access and try again.");
    } finally {
      if (operation.current === controller) {
        operation.current = null;
        if (active.current) setBusy(false);
      }
    }
  }
  async function open(id: string) {
    if (disabled || operation.current) return;
    const controller = new AbortController();
    operation.current = controller;
    setBusy(true);
    setNotice("");
    setSelected(null);
    try {
      const data = detailSchema.parse(
        (
          await apiRequest<unknown>(`/staff/vehicles/intake/messages/${id}`, {
            signal: controller.signal,
          })
        ).data,
      );
      if (!valid(controller)) return;
      if (data.id !== id || data.kind !== data.content.kind)
        throw new Error("Invalid intake message");
      setSelected(data);
    } catch {
      if (valid(controller))
        setNotice("This message could not be opened. Please try again.");
    } finally {
      if (operation.current === controller) {
        operation.current = null;
        if (active.current) setBusy(false);
      }
    }
  }
  async function reviewSelectedDetails() {
    if (disabled || operation.current || !detailIds.length || !items) return;
    const controller = new AbortController();
    operation.current = controller;
    setBusy(true);
    setNotice("");
    setCombinedText(null);
    const chosen = items
      .filter((item) => detailIds.includes(item.id))
      .sort(
        (a, b) => a.receivedAt.localeCompare(b.receivedAt) || a.id.localeCompare(b.id),
      );
    const entries = new Map<string, string>();
    let position = 0;
    let failed = false;
    async function worker() {
      while (position < chosen.length && valid(controller)) {
        const item = chosen[position++]!;
        try {
          const data = detailSchema.parse(
            (
              await apiRequest<unknown>(`/staff/vehicles/intake/messages/${item.id}`, {
                signal: controller.signal,
              })
            ).data,
          );
          if (
            data.id !== item.id ||
            data.kind !== item.kind ||
            data.kind !== data.content.kind
          )
            throw new Error();
          const text =
            data.content.kind === "text"
              ? data.content.text
              : data.content.kind === "image"
                ? data.content.caption
                : undefined;
          if (!text?.trim()) throw new Error();
          entries.set(item.id, text.trim());
        } catch {
          failed = true;
        }
      }
    }
    try {
      await Promise.all(
        Array.from({ length: Math.min(3, chosen.length) }, () => worker()),
      );
      if (!valid(controller)) return;
      if (failed || entries.size !== chosen.length) {
        setNotice(
          "Some selected messages could not be read or had no details. Your selection is unchanged; review or retry them.",
        );
        return;
      }
      const combined = chosen.map((item) => entries.get(item.id)!).join("\n");
      if (combined.length > 16384) {
        setNotice(
          "The selected details exceed the 16,384-character limit. Select fewer messages.",
        );
        return;
      }
      setCombinedText(combined);
    } finally {
      if (operation.current === controller) {
        operation.current = null;
        if (active.current) setBusy(false);
      }
    }
  }
  async function addPhotos(ids: string[], single = false) {
    if (disabled || operation.current || !ids.length) return;
    const controller = new AbortController();
    operation.current = controller;
    setBusy(true);
    setNotice("");
    const successful: { id: string; file: File }[] = [],
      failed: string[] = [];
    let position = 0;
    async function worker() {
      while (position < ids.length && valid(controller)) {
        const id = ids[position++]!;
        try {
          successful.push({
            id,
            file: await fetchVehicleIntakePhoto(id, controller.signal),
          });
        } catch {
          failed.push(id);
        }
      }
    }
    try {
      await Promise.all(Array.from({ length: Math.min(3, ids.length) }, () => worker()));
      if (!valid(controller)) return;
      const order = new Map(ids.map((id, index) => [id, index]));
      successful.sort((a, b) => order.get(a.id)! - order.get(b.id)!);
      const result = latestPhotoHandler.current(successful);
      setPhotoIds((previous) =>
        previous.filter(
          (id) => !ids.includes(id) || failed.includes(id) || result.full.includes(id),
        ),
      );
      if (single)
        setNotice(
          result.added.length
            ? "Photo added for review after saving. It has not been uploaded."
            : failed.length
              ? "The photo could not be retrieved. It may have expired or the connection may not be configured."
              : "This photo is already selected or the 20-photo limit has been reached.",
        );
      else
        setNotice(
          `${result.added.length} ${result.added.length === 1 ? "photo added" : "photos added"} for review. ${result.duplicates.length} already selected; ${result.full.length} exceeded the 20-photo limit; ${failed.length} could not be retrieved. Failed or excess photos remain selected for retry. Photos have not been uploaded.`,
        );
    } finally {
      if (operation.current === controller) {
        operation.current = null;
        if (active.current) setBusy(false);
      }
    }
  }
  const content = selected?.content;
  const text =
    content?.kind === "text"
      ? content.text
      : content?.kind === "image"
        ? content.caption
        : undefined;
  return (
    <section className="vc-inbox" aria-labelledby="vehicle-inbox-title">
      <h3 id="vehicle-inbox-title">WhatsApp messages</h3>
      <p>
        Authorized messages appear here once WhatsApp delivery is configured. Select
        photos for review after saving; provider photos may expire. Select details from
        messages that describe the same vehicle.
      </p>
      <button
        type="button"
        className="button secondary"
        disabled={disabled || busy}
        onClick={() => void load()}
      >
        {items ? "Refresh messages" : "Review stored messages"}
      </button>
      {notice && <p role="alert">{notice}</p>}
      {busy && <p role="status">Loading messages…</p>}
      {items?.length === 0 && <p>No stored messages to review.</p>}
      {!!items?.length && (
        <ul aria-label="Stored vehicle messages">
          {items.map((item, index) => (
            <li key={item.id}>
              {item.kind === "image" && (
                <label className="vc-inbox-select">
                  <input
                    type="checkbox"
                    checked={photoIds.includes(item.id)}
                    disabled={
                      disabled ||
                      busy ||
                      (photoIds.length >= 20 && !photoIds.includes(item.id))
                    }
                    onChange={(event) => {
                      const checked = event.target.checked;
                      setPhotoIds((previous) =>
                        checked
                          ? [...previous, item.id]
                          : previous.filter((id) => id !== item.id),
                      );
                    }}
                  />{" "}
                  Select photo {index + 1} · {new Date(item.receivedAt).toLocaleString()}
                </label>
              )}
              {item.kind !== "unsupported" && (
                <label className="vc-inbox-select">
                  <input
                    type="checkbox"
                    checked={detailIds.includes(item.id)}
                    disabled={
                      disabled ||
                      busy ||
                      (detailIds.length >= 20 && !detailIds.includes(item.id))
                    }
                    onChange={(event) => {
                      const checked = event.target.checked;
                      setCombinedText(null);
                      setDetailIds((previous) =>
                        checked
                          ? [...previous, item.id]
                          : previous.filter((id) => id !== item.id),
                      );
                    }}
                  />{" "}
                  Select details {index + 1} ·{" "}
                  {new Date(item.receivedAt).toLocaleString()}
                </label>
              )}
              <button
                type="button"
                className="button secondary"
                disabled={disabled || busy}
                onClick={() => void open(item.id)}
              >
                {item.kind === "text"
                  ? "Text"
                  : item.kind === "image"
                    ? "Image caption"
                    : "Unsupported message"}{" "}
                · {new Date(item.receivedAt).toLocaleString()}
              </button>
            </li>
          ))}
        </ul>
      )}
      {detailIds.length > 0 && (
        <button
          type="button"
          className="button secondary"
          disabled={disabled || busy}
          onClick={() => void reviewSelectedDetails()}
        >
          Review {detailIds.length} selected{" "}
          {detailIds.length === 1 ? "message" : "messages"}
        </button>
      )}
      {combinedText !== null && (
        <div className="vc-inbox-message">
          <h4>Selected details for review</h4>
          <p>
            Check that these messages describe the same vehicle. Conflicting suggestions
            will be skipped.
          </p>
          <pre>{combinedText}</pre>
          <button
            type="button"
            className="button secondary"
            disabled={disabled || busy}
            onClick={() => {
              if (draftIdentity() === `${owner}:${role}`) onUseText(combinedText);
            }}
          >
            Use selected details
          </button>
          <button
            type="button"
            className="button secondary"
            onClick={() => setCombinedText(null)}
          >
            Close selected details
          </button>
        </div>
      )}
      {photoIds.length > 0 && (
        <button
          type="button"
          className="button secondary"
          disabled={disabled || busy}
          onClick={() => void addPhotos(photoIds)}
        >
          Add {photoIds.length} selected {photoIds.length === 1 ? "photo" : "photos"}
        </button>
      )}
      {nextCursor && (
        <button
          type="button"
          className="button secondary"
          disabled={disabled || busy}
          onClick={() => void load(nextCursor)}
        >
          Load more messages
        </button>
      )}
      {selected && (
        <div className="vc-inbox-message">
          <h4>Message for review</h4>
          {text ? (
            <>
              <pre>{text}</pre>
              <button
                type="button"
                className="button secondary"
                disabled={disabled}
                onClick={() => {
                  if (draftIdentity() === `${owner}:${role}`) onUseText(text);
                }}
              >
                Use these details
              </button>
            </>
          ) : (
            <p>
              {content?.kind === "image"
                ? "This image has no caption."
                : "This message type cannot be used for vehicle details."}
            </p>
          )}
          {content?.kind === "image" && (
            <button
              type="button"
              className="button secondary"
              disabled={disabled || busy}
              onClick={() => void addPhotos([selected.id], true)}
            >
              Add photo for review
            </button>
          )}
          <button
            type="button"
            className="button secondary"
            onClick={() => setSelected(null)}
          >
            Close message
          </button>
        </div>
      )}
    </section>
  );
}
