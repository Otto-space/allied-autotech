/* @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { SESSION_CHANGED } from "@/lib/api/client";
import { setDraftIdentity } from "@/lib/forms/drafts";
import {
  clearVehiclePhotos,
  stageVehiclePhotos,
  takeVehiclePhotos,
} from "@/lib/forms/vehicle-photo-handoff";

const owner = "synthetic-owner:ADMIN";
const file = () => new File(["photo"], "front.jpg", { type: "image/jpeg" });

afterEach(() => {
  clearVehiclePhotos();
  setDraftIdentity(null);
  vi.useRealTimers();
});

describe("vehicle photo handoff", () => {
  it("only releases photos once for the same account and confirmed record", () => {
    setDraftIdentity(owner);
    const photo = file();
    stageVehiclePhotos(owner, "vehicle-one", [photo]);
    expect(takeVehiclePhotos(owner, "vehicle-two")).toEqual([]);
    expect(takeVehiclePhotos(owner, "vehicle-one")).toEqual([photo]);
    expect(takeVehiclePhotos(owner, "vehicle-one")).toEqual([]);
  });
  it("discards photos on session change or expiry", () => {
    vi.useFakeTimers();
    setDraftIdentity(owner);
    stageVehiclePhotos(owner, "vehicle-one", [file()]);
    window.dispatchEvent(new Event(SESSION_CHANGED));
    expect(takeVehiclePhotos(owner, "vehicle-one")).toEqual([]);
    stageVehiclePhotos(owner, "vehicle-one", [file()]);
    expect(vi.getTimerCount()).toBe(1);
    vi.advanceTimersByTime(10 * 60 * 1000);
    expect(vi.getTimerCount()).toBe(0);
    expect(takeVehiclePhotos(owner, "vehicle-one")).toEqual([]);
  });
  it("does not expose a pending handoff after the account identity changes", () => {
    setDraftIdentity(owner);
    stageVehiclePhotos(owner, "vehicle-one", [file()]);
    setDraftIdentity("other:ADMIN");
    expect(takeVehiclePhotos("other:ADMIN", "vehicle-one")).toEqual([]);
    setDraftIdentity(owner);
    expect(takeVehiclePhotos(owner, "vehicle-one")).toEqual([]);
  });
  it("rejects unsupported files and refuses a different account", () => {
    setDraftIdentity(owner);
    expect(() => stageVehiclePhotos("other:ADMIN", "vehicle-one", [file()])).toThrow();
    expect(() =>
      stageVehiclePhotos(owner, "vehicle-one", [
        new File(["x"], "note.pdf", { type: "application/pdf" }),
      ]),
    ).toThrow();
    expect(() =>
      stageVehiclePhotos(owner, "vehicle-one", Array.from({ length: 21 }, file)),
    ).toThrow();
  });
});
