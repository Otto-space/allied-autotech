"use client";
import { newVehicleLotNumber } from "@/lib/admin/vehicle-lot-number";
import { VehicleEngineFields } from "./vehicle-engine-fields";
import { VehicleFeatureFields } from "./vehicle-feature-fields";
import { VehicleOwnerFields } from "./vehicle-owner-fields";
import { GoogleDriveImport } from "./google-drive-import";
import { VehicleIntakeInbox } from "./vehicle-intake-inbox";
import { VehicleBatchDraftReview } from "./vehicle-batch-draft-review";
import {
  VehicleCreationLockError,
  withVehicleCreationLock,
} from "@/lib/admin/vehicle-creation-lock";
import {
  createReviewedVehicleBatch,
  type ReviewedBatchVehicle,
} from "@/lib/admin/vehicle-stock-batch";
import {
  readVehicleBatch,
  vehicleBatchStorageOwnerPrefix,
  startVehicleBatch,
  checkpointVehicleBatch,
  clearVehicleBatch,
  type VehicleBatchCheckpoint,
} from "@/lib/admin/vehicle-stock-batch-checkpoint";
import {
  cacheBatchVehiclePhotos,
  handoffBatchVehiclePhotos,
  clearBatchVehiclePhotos,
} from "@/lib/admin/vehicle-stock-batch-photos";
import {
  previewVehicleFolders,
  type VehicleFolderPreview,
} from "@/lib/forms/vehicle-folder-preview";
import {
  groupVehicleFolders,
  type VehicleFolderGroup,
} from "@/lib/forms/vehicle-folder-groups";
import { parseVehicleText, type VehicleTextField } from "@/lib/forms/vehicle-text-intake";
import { CountryField } from "./country-field";
import { vehicleLabel } from "@/lib/vehicle-discovery";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  ArrowLeft,
  ArrowRight,
  CarFront,
  ChevronRight,
  Image as ImageIcon,
  Tag,
} from "lucide-react";
import { apiRequest, ApiError, SESSION_CHANGED } from "@/lib/api/client";
import { validateAssetFile } from "@/lib/api/vehicle-assets";
import {
  stageVehiclePhotos,
  clearVehiclePhotos,
} from "@/lib/forms/vehicle-photo-handoff";
import { parseOwnStaffProfile } from "@/lib/api/capability-schemas";
import { useResource } from "@/lib/api/use-resource";
import { parseWorkVehicleStock } from "@/lib/admin/work-vehicle-stock";
import {
  clearStockCreation,
  confirmStockCreation,
  markStockCreation,
  parseCreatedStock,
  readStockCreation,
  stockCreationDraft,
  type StockCreationState,
  type StockCreationPending,
} from "@/lib/admin/vehicle-stock-creation";
import {
  recordSchema,
  vehicleDefaults,
  vehicleRecordBody,
  type VehicleRecordValues,
} from "@/lib/forms/vehicle-record";
import { draftIdentity, draftKey, forgetDraft, readDraft } from "@/lib/forms/drafts";
import { vehicleEnums } from "@/lib/api/staff-vehicle-schemas";
import { formatKobo } from "@/lib/format/money";
import { formatBusinessDate } from "@/lib/format/date";
import { useAccountSession, useOwnStaffPermissions } from "./dashboard-shell";
import { AdminBranchPicker } from "./admin-branch-picker";
import { Feedback } from "./feedback";
import { MutationReview, type MutationProposal } from "./mutation-review";
const subscribeFolderSupport = () => () => {};
const folderSupport = () =>
  typeof HTMLInputElement !== "undefined" &&
  "webkitdirectory" in HTMLInputElement.prototype;
const serverFolderSupport = () => false;
const roles = ["STAFF", "ADMIN", "SUPER_ADMIN"];
export function WorkVehicleCreate() {
  const session = useAccountSession();
  if (!session) return null;
  return (
    <div className="work-vehicle-create">
      <nav className="vc-breadcrumb" aria-label="Breadcrumb">
        <Link href="/admin">Overview</Link>
        <ChevronRight aria-hidden="true" />
        <Link href="/admin/vehicles">Vehicle stock</Link>
        <ChevronRight aria-hidden="true" />
        <span aria-current="page">Add vehicle record</span>
      </nav>
      <header className="vc-header">
        <div>
          <h1>Add vehicle record</h1>
          <p>Record the vehicle first. Photos and sale listings follow.</p>
        </div>
        <Link className="vc-back" href="/admin/vehicles">
          <ArrowLeft size={16} aria-hidden="true" />
          Back to vehicle stock
        </Link>
      </header>
      {session && roles.includes(session.user.role) ? (
        <CreationAccess
          key={`${session.user.id}:${session.user.role}`}
          owner={session.user.id}
          role={session.user.role}
        />
      ) : (
        <Feedback message="Staff access is required to create a vehicle record." />
      )}
    </div>
  );
}
function CreationAccess({ owner, role }: { owner: string; role: string }) {
  const profile = useOwnStaffPermissions(),
    row = profile.data;
  const invalid =
    !!row && (row.id !== owner || row.role !== role || row.status !== "ACTIVE");
  if (profile.error || profile.refreshError || invalid)
    return (
      <div className="vc-state">
        <Feedback
          message={
            profile.error ||
            profile.refreshError ||
            "Current vehicle creation access could not be confirmed."
          }
        />
        <button
          className="button secondary"
          disabled={profile.loading || profile.refreshing}
          onClick={profile.refresh}
        >
          Retry creation access
        </button>
      </div>
    );
  if (!row) return <p role="status">Checking vehicle creation access…</p>;
  if (role === "STAFF" && !row.staffProfile?.branchId)
    return (
      <div className="vc-state">
        <p>
          An active branch assignment is required to create a vehicle record. Contact your
          administrator.
        </p>
        <button className="button secondary" onClick={profile.refresh}>
          Refresh staff profile
        </button>
      </div>
    );
  return role === "STAFF" ? (
    <AssignedCreationBranch
      key={row.staffProfile!.branchId!}
      owner={owner}
      role={role}
      branchId={row.staffProfile!.branchId!}
    />
  ) : (
    <CreationWorkspace owner={owner} role={role} />
  );
}
function AssignedCreationBranch({
  owner,
  role,
  branchId,
}: {
  owner: string;
  role: string;
  branchId: string;
}) {
  const parse = useCallback(
    (v: unknown) => parseWorkVehicleStock(v, role, branchId),
    [role, branchId],
  );
  const scope = useResource("/staff/vehicles?limit=1", parse);
  if (scope.error || scope.refreshError || !scope.data)
    return (
      <div className="vc-state">
        {scope.loading ? (
          <p role="status">Checking assigned branch access…</p>
        ) : (
          <>
            <Feedback
              message={
                scope.error ||
                scope.refreshError ||
                "Assigned branch access could not be confirmed."
              }
            />
            <button className="button secondary" onClick={scope.refresh}>
              Retry assigned branch
            </button>
          </>
        )}
      </div>
    );
  return (
    <CreationWorkspace
      owner={owner}
      role={role}
      branchId={branchId}
      branchName={scope.data.items[0]?.branch.name}
    />
  );
}
const branchSchema = z.object({
  id: z.uuid(),
  name: z.string().min(1),
  isActive: z.literal(true),
});
function CreationWorkspace({
  owner,
  role,
  branchId,
  branchName,
}: {
  owner: string;
  role: string;
  branchId?: string;
  branchName?: string;
}) {
  const router = useRouter(),
    [recovery, setRecovery] = useState<StockCreationState | undefined>(() =>
      readStockCreation(owner, role),
    ),
    [proposal, setProposal] = useState<MutationProposal | null>(null),
    [checking, setChecking] = useState(false),
    [message, setMessage] = useState<string>(),
    [acknowledged, setAcknowledged] = useState(false),
    [generation, setGeneration] = useState(0);
  const [folderPhotos, setFolderPhotos] = useState<File[]>([]);
  const [batchRecovery, setBatchRecovery] = useState<
    VehicleBatchCheckpoint | "unknown" | undefined
  >(() => {
    try {
      return readVehicleBatch(owner, role);
    } catch {
      return "unknown";
    }
  });
  const [batchAcknowledged, setBatchAcknowledged] = useState(false);
  const [batchStatus, setBatchStatus] = useState("");
  const active = useRef(true),
    request = useRef<AbortController | null>(null);
  const includeCost = role !== "STAFF",
    draft = stockCreationDraft(branchId);
  useEffect(() => {
    active.current = true;
    const invalidate = () => {
      request.current?.abort();
      setFolderPhotos([]);
      clearVehiclePhotos();
    };
    window.addEventListener(SESSION_CHANGED, invalidate);
    return () => {
      active.current = false;
      window.removeEventListener(SESSION_CHANGED, invalidate);
      request.current?.abort();
    };
  }, []);
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      try {
        if (
          event.storageArea !== window.localStorage ||
          (event.key !== null &&
            !event.key.startsWith(vehicleBatchStorageOwnerPrefix(owner)))
        )
          return;
        const updated = readVehicleBatch(owner, role);
        if (!updated || updated === "unknown") clearBatchVehiclePhotos();
        setBatchRecovery(updated);
        setBatchAcknowledged(false);
      } catch {
        clearBatchVehiclePhotos();
        setBatchRecovery("unknown");
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [owner, role]);
  function current(signal: AbortSignal) {
    if (!active.current || signal.aborted || draftIdentity() !== `${owner}:${role}`)
      throw Error("Vehicle account changed");
  }
  async function access(signal: AbortSignal, selectedBranch?: string) {
    const profile = parseOwnStaffProfile(
      (await apiRequest("/staff/profile", { signal })).data,
    );
    current(signal);
    if (
      profile.id !== owner ||
      profile.role !== role ||
      profile.status !== "ACTIVE" ||
      !roles.includes(profile.role)
    )
      throw Error("Current vehicle creation access could not be confirmed.");
    if (role === "STAFF") {
      if (!branchId || profile.staffProfile?.branchId !== branchId)
        throw Error(
          "Your branch assignment changed. Reload this page to start a draft for the current branch.",
        );
      const scope = parseWorkVehicleStock(
        (await apiRequest("/staff/vehicles?limit=1", { signal })).data,
        role,
        branchId,
      );
      current(signal);
      return scope.items[0]?.branch.name ?? "Assigned workshop branch";
    }
    if (selectedBranch) {
      const branch = branchSchema.parse(
        (await apiRequest(`/admin/branches/${selectedBranch}`, { signal })).data,
      );
      current(signal);
      if (branch.id !== selectedBranch)
        throw Error("The selected branch could not be confirmed.");
      return branch.name;
    }
    return "";
  }
  async function reviewBatch(items: ReviewedBatchVehicle[]) {
    if (proposal || recovery || batchRecovery || request.current || !active.current)
      return;
    const controller = new AbortController();
    request.current = controller;
    setChecking(true);
    setMessage(undefined);
    try {
      await access(controller.signal, items[0]?.body.branchId);
      current(controller.signal);
      setProposal({
        title: "Create these vehicle records?",
        description:
          "Records are created one at a time. Photos are not uploaded; open each confirmed vehicle to review its selected photos. The batch stops if any outcome is uncertain. Recovery references remain on this browser; photos must be reselected after the tab closes or reloads.",
        facts: items.map((item, index) => ({
          label: `Vehicle ${index + 1}`,
          value: `${item.body.stockNumber} · ${item.body.year} ${item.body.make} ${item.body.model} · ${item.body.condition} · ${item.photos.length} photos`,
        })),
        retrySafely: false,
        retryAfterRejection: false,
        submit: async () => {
          if (request.current || !active.current)
            throw Error("Vehicle creation is blocked");
          const confirm = new AbortController();
          request.current = confirm;
          try {
            await withVehicleCreationLock(owner, async () => {
              await access(confirm.signal, items[0]?.body.branchId);
              current(confirm.signal);
              const batch = startVehicleBatch(owner, role, items);
              setBatchRecovery(batch);
              setBatchStatus("Creating reviewed vehicles one at a time…");
              const result = await createReviewedVehicleBatch({
                owner,
                role,
                items,
                signal: confirm.signal,
                checkAccess: async (selectedBranch, signal) => {
                  await access(signal, selectedBranch);
                  current(signal);
                },
                recordConfirmed: async (saved, photos) => {
                  await checkpointVehicleBatch(owner, role, batch.id, saved, photos);
                  cacheBatchVehiclePhotos(owner, role, batch.id, saved.vehicleId, photos);
                  if (active.current) setBatchRecovery(readVehicleBatch(owner, role));
                },
              });
              current(confirm.signal);
              setBatchRecovery(readVehicleBatch(owner, role));
              setRecovery(readStockCreation(owner, role));
              setBatchStatus(
                result.reason
                  ? `Batch stopped at vehicle ${(result.stoppedAt ?? 0) + 1}. Check the progress and reconcile any uncertain result before continuing.`
                  : `${result.confirmed.length} vehicle records created.`,
              );
            });
          } catch (error) {
            if (error instanceof VehicleCreationLockError) {
              const rejected = new ApiError(409, { error: { code: "REQUEST_FAILED" } });
              rejected.message = error.message;
              throw rejected;
            }
            throw error;
          } finally {
            request.current = null;
          }
        },
      });
    } catch {
      if (active.current)
        setMessage(
          "The batch was not sent. Check your access and selected branch, then review again.",
        );
    } finally {
      request.current = null;
      if (active.current) setChecking(false);
    }
  }
  async function review(values: VehicleRecordValues) {
    if (proposal || recovery || batchRecovery || request.current || !active.current)
      return;
    const controller = new AbortController();
    request.current = controller;
    setChecking(true);
    setMessage(undefined);
    const body = {
      ...vehicleRecordBody(values, includeCost),
      branchId: branchId ?? values.branchId,
      stockNumber: values.stockNumber.toUpperCase(),
    };
    try {
      const name = await access(controller.signal, body.branchId);
      current(controller.signal);
      if (readStockCreation(owner, role) !== undefined) {
        setRecovery(readStockCreation(owner, role));
        throw Error("An earlier vehicle creation needs reconciliation.");
      }
      const human = (value: string | null | undefined) =>
        value
          ? value
              .replaceAll("_", " ")
              .toLowerCase()
              .replace(/^./, (c) => c.toUpperCase())
          : "Not recorded";
      const facts = [
        { label: "Workshop branch", value: name },
        ...(folderPhotos.length
          ? [
              {
                label: "Selected photos",
                value: `${folderPhotos.length} to review after saving; not yet uploaded`,
              },
            ]
          : []),
        { label: "Branch reference", value: body.branchId },
        { label: "Lot number", value: body.stockNumber },
        { label: "Make", value: body.make },
        { label: "Model", value: body.model },
        { label: "Model year", value: String(body.year) },
        { label: "Trim", value: body.trim ?? "Not recorded" },
        { label: "Condition", value: human(body.condition) },
        {
          label: "Mileage",
          value:
            body.mileageKm == null
              ? "Not recorded"
              : `${body.mileageKm.toLocaleString("en-NG")} km`,
        },
        { label: "Transmission", value: human(body.transmission) },
        {
          label: "Final assembly country",
          value: body.manufactureCountryCode
            ? vehicleLabel(body.manufactureCountryCode)
            : "Not recorded",
        },
        {
          label: "Engine / Power type",
          value: body.powertrain ? vehicleLabel(body.powertrain) : "Not recorded",
        },
        {
          label: "Engine capacity (cc)",
          value:
            body.engineCapacityCc == null
              ? "Not recorded"
              : String(body.engineCapacityCc),
        },
        {
          label: "Additional features",
          value:
            body.features?.map((item, index) => `${index + 1}. ${item}`).join("\n") ||
            "Not recorded",
        },
        { label: "Fuel type", value: human(body.fuelType) },
        { label: "Body type", value: human(body.bodyType) },
        { label: "Engine details", value: body.engineDetails || "Not recorded" },
        { label: "Drive system", value: human(body.driveType) },
        { label: "Engine code", value: body.engineCode ?? "Not recorded" },
        { label: "Cylinders", value: String(body.cylinders ?? "Not recorded") },
        {
          label: "Owner-reported condition",
          value: body.ownerReportedCondition ?? "Not recorded",
        },
        {
          label: "Owner-reported known issues",
          value: body.ownerReportedIssues ?? "Not recorded",
        },
        { label: "Engine size", value: body.engineSize ?? "Not recorded" },
        { label: "Colour", value: body.color ?? "Not recorded" },
        { label: "Doors", value: body.doors?.toString() ?? "Not recorded" },
        { label: "Seats", value: body.seats?.toString() ?? "Not recorded" },
        { label: "VIN", value: body.vin ?? "Not recorded" },
        { label: "Chassis number", value: body.chassisNumber ?? "Not recorded" },
        {
          label: "Registration number",
          value: body.registrationNumber ?? "Not recorded",
        },
        ...(includeCost
          ? [
              {
                label: "Acquisition cost",
                value:
                  body.acquisitionCostKobo == null
                    ? "Not recorded"
                    : formatKobo(body.acquisitionCostKobo),
              },
            ]
          : []),
        {
          label: "Acquired at",
          value: body.acquiredAt ? formatBusinessDate(body.acquiredAt) : "Not recorded",
        },
      ];
      let sent = false,
        pending: StockCreationPending | undefined;
      setProposal({
        title: "Create this stock record?",
        description:
          "Review all permitted vehicle details. This creates a stock record only. It does not create or publish a sale listing. Photos are added after saving. Empty optional fields are recorded as not set.",
        facts,
        retryAfterRejection: false,
        onUncertain: () => {
          if (sent && active.current)
            setRecovery(readStockCreation(owner, role) ?? "unknown");
        },
        submit: async () => {
          if (request.current || !active.current)
            throw Error("Vehicle creation is blocked");
          const confirm = new AbortController();
          request.current = confirm;
          try {
            await withVehicleCreationLock(owner, async () => {
              await access(confirm.signal, body.branchId);
              current(confirm.signal);
              if (readVehicleBatch(owner, role) !== undefined)
                throw Error("An existing vehicle batch needs review.");
              pending = markStockCreation(owner, role, body.stockNumber, body.branchId);
              setRecovery(pending);
              sent = true;
              const response = await apiRequest("/staff/vehicles", {
                method: "POST",
                csrf: true,
                idempotencyKey: pending.token,
                body,
                signal: confirm.signal,
              });
              const saved = parseCreatedStock(response.data, body, role);
              current(confirm.signal);
              const state = confirmStockCreation(owner, role, pending, saved.id);
              setRecovery(state);
              forgetDraft(draftKey(`${owner}:${role}`, "/admin/vehicles/new", draft));
              if (folderPhotos.length) {
                try {
                  stageVehiclePhotos(`${owner}:${role}`, saved.id, folderPhotos);
                } catch {
                  setMessage(
                    "The vehicle was saved, but the selected photos could not be carried forward. Open its photo editor and select them again.",
                  );
                  return;
                }
              }
              router.push(`/admin/vehicles/${saved.id}#vehicle-photos`);
            });
          } catch (error) {
            if (!sent && error instanceof VehicleCreationLockError) {
              const rejected = new ApiError(409, { error: { code: "REQUEST_FAILED" } });
              rejected.message = error.message;
              throw rejected;
            }
            if (sent && error instanceof ApiError && [408, 429].includes(error.status))
              throw Error("Vehicle creation needs reconciliation.");
            if (
              sent &&
              pending &&
              error instanceof ApiError &&
              error.status >= 400 &&
              error.status < 500
            ) {
              clearStockCreation(owner, role, pending.token);
              sent = false;
              if (active.current) setRecovery(undefined);
            }
            if (!sent && !(error instanceof ApiError)) {
              if (active.current) {
                setRecovery(readStockCreation(owner, role));
                setMessage(
                  "No vehicle request was sent. Check your current access, branch and browser recovery storage, then review again.",
                );
              }
              const rejected = new ApiError(400, { error: { code: "REQUEST_FAILED" } });
              rejected.message =
                "No vehicle request was sent. Check current access, branch and recovery storage before reviewing again.";
              throw rejected;
            }
            throw error;
          } finally {
            request.current = null;
          }
        },
      });
    } catch {
      if (active.current)
        setMessage(
          "The vehicle request was not sent. Check your current access and selected active branch. If your assignment changed, reload this page.",
        );
    } finally {
      request.current = null;
      if (active.current) setChecking(false);
    }
  }
  async function startNew() {
    if (
      request.current ||
      checking ||
      !active.current ||
      (!acknowledged && !(typeof recovery === "object" && recovery.kind === "confirmed"))
    )
      return;
    const controller = new AbortController();
    request.current = controller;
    setChecking(true);
    setMessage(undefined);
    try {
      await access(controller.signal);
      current(controller.signal);
      clearStockCreation(owner, role);
      forgetDraft(draftKey(`${owner}:${role}`, "/admin/vehicles/new", draft));
      setRecovery(undefined);
      setAcknowledged(false);
      setFolderPhotos([]);
      clearVehiclePhotos();
      setGeneration((v) => v + 1);
    } catch {
      if (active.current)
        setMessage(
          "A new draft could not be opened. Check current access and browser storage; the previous request will not be resent.",
        );
    } finally {
      request.current = null;
      if (active.current) setChecking(false);
    }
  }
  function openBatchVehicle(batchId: string, vehicleId: string) {
    try {
      handoffBatchVehiclePhotos(owner, role, batchId, vehicleId);
      router.push(`/admin/vehicles/${vehicleId}#vehicle-photos`);
    } catch {
      setMessage(
        "The selected photos could not be carried forward. Open the vehicle and reselect them.",
      );
    }
  }
  async function resolveBatch() {
    if (!batchRecovery || !batchAcknowledged || recovery || proposal || request.current)
      return;
    try {
      await withVehicleCreationLock(owner, async () => {
        clearVehicleBatch(
          owner,
          role,
          batchRecovery === "unknown" ? null : batchRecovery.id,
          true,
        );
      });
      clearBatchVehiclePhotos();
      setBatchRecovery(undefined);
      setBatchAcknowledged(false);
      setBatchStatus("");
      setGeneration((value) => value + 1);
    } catch (error) {
      setMessage(
        error instanceof VehicleCreationLockError
          ? error.message
          : "Batch recovery could not be cleared. Resolve the vehicle outcome and check access first.",
      );
    }
  }
  const pending =
      recovery && !(typeof recovery === "object" && recovery.kind === "confirmed"),
    confirmed =
      typeof recovery === "object" && recovery.kind === "confirmed"
        ? recovery
        : undefined;
  return (
    <>
      <Feedback message={message} />
      {batchRecovery && (
        <section
          className="vc-state vc-batch-progress"
          aria-labelledby="vehicle-batch-progress-title"
        >
          <h2 id="vehicle-batch-progress-title">Vehicle batch progress</h2>
          <p role="status">
            {batchStatus ||
              "Review confirmed records and reconcile any unconfirmed vehicles before starting another batch."}
          </p>
          <p>
            Photos are not uploaded. Open each confirmed vehicle to review its selected
            photos. Confirmed vehicles&apos; photos are held in memory for up to 30
            minutes; unconfirmed vehicles&apos; photos and all photos after a reload or
            tab closure must be reselected.
          </p>
          {batchRecovery === "unknown" ? (
            <p>
              Batch details are unavailable or belong to an earlier role. Check vehicle
              stock with an administrator before clearing this recovery; your current
              access may not show every branch.
            </p>
          ) : (
            <ol className="vc-batch-list">
              {batchRecovery.entries.map((entry) => (
                <li key={entry.stockNumber}>
                  <strong>{entry.stockNumber}</strong> —{" "}
                  {entry.vehicleId ? "Record confirmed" : "Not confirmed"};{" "}
                  {entry.photoCount} {entry.photoCount === 1 ? "photo" : "photos"}.
                  {entry.vehicleId ? (
                    <button
                      type="button"
                      className="button secondary"
                      disabled={!!proposal || checking}
                      onClick={() => openBatchVehicle(batchRecovery.id, entry.vehicleId!)}
                    >
                      Open vehicle and review photos
                    </button>
                  ) : (
                    <Link
                      className="text-link"
                      href={`/admin/vehicles?search=${encodeURIComponent(entry.stockNumber)}`}
                    >
                      Check stock
                    </Link>
                  )}
                </li>
              ))}
            </ol>
          )}
          <label className="check-label">
            <input
              type="checkbox"
              checked={batchAcknowledged}
              disabled={!!proposal || checking}
              onChange={(event) => setBatchAcknowledged(event.target.checked)}
            />{" "}
            I checked the batch outcomes and understand that selected photos may need to
            be reselected.
          </label>
          <button
            type="button"
            className="button secondary"
            disabled={!batchAcknowledged || !!recovery || !!proposal || checking}
            onClick={() => void resolveBatch()}
          >
            Finish batch recovery
          </button>
        </section>
      )}{" "}
      {recovery ? (
        <section className="vc-state" aria-labelledby="vc-recovery-title">
          <h2 id="vc-recovery-title">
            {confirmed
              ? "Continue with the saved vehicle"
              : "Vehicle creation needs reconciliation"}
          </h2>
          <p>
            {confirmed
              ? "A confirmed creation response was received. Continue to the record to add photos and review its current details."
              : "The previous creation outcome is not confirmed. Check vehicle stock before starting another draft. Reloading or opening this page does not resend the request."}
          </p>
          {typeof recovery === "object" && recovery.kind === "pending" && (
            <p>
              Reviewed lot number: <strong>{recovery.stockNumber}</strong>
            </p>
          )}
          <div className="actions">
            {confirmed ? (
              <Link
                className="button"
                href={`/admin/vehicles/${confirmed.vehicleId}#vehicle-photos`}
              >
                Open vehicle photo editor
              </Link>
            ) : (
              <Link
                className="button secondary"
                href={`/admin/vehicles${typeof recovery === "object" && recovery.kind === "pending" ? `?search=${encodeURIComponent(recovery.stockNumber)}` : ""}`}
              >
                Check vehicle stock
              </Link>
            )}
          </div>
          {pending && (
            <label className="check-label">
              <input
                type="checkbox"
                checked={acknowledged}
                onChange={(event) => setAcknowledged(event.target.checked)}
              />
              I checked vehicle stock and understand that a new draft does not determine
              the previous request outcome.
            </label>
          )}
          <button
            className="button secondary"
            disabled={checking || !!proposal || (!!pending && !acknowledged)}
            onClick={() => void startNew()}
          >
            {batchRecovery ? "Resolve vehicle recovery" : "Start another vehicle draft"}
          </button>
        </section>
      ) : batchRecovery ? null : (
        <div className="vc-layout">
          <CreationForm
            key={generation}
            owner={owner}
            role={role}
            branchId={branchId}
            branchName={branchName}
            includeCost={includeCost}
            draft={draft}
            disabled={checking || !!proposal}
            onReview={review}
            onReviewBatch={reviewBatch}
            onFolderPhotosChange={setFolderPhotos}
            folderPhotos={folderPhotos}
          />
          <aside className="vc-guidance" aria-labelledby="vc-guidance-title">
            <h2 id="vc-guidance-title">After you save</h2>
            <ol>
              <li>
                <CarFront aria-hidden="true" />
                <div>
                  <strong>Save stock record</strong>
                  <p>Keep the vehicle details on record in your workshop.</p>
                </div>
              </li>
              <li>
                <ImageIcon aria-hidden="true" />
                <div>
                  <strong>Add photos and choose a primary image</strong>
                  <p>The saved record opens in its photo editor.</p>
                </div>
              </li>
              <li>
                <Tag aria-hidden="true" />
                <div>
                  <strong>Create a sale listing</strong>
                  <p>Review listing details separately when the stock record is ready.</p>
                </div>
              </li>
            </ol>
            <p className="vc-note">
              Saving a stock record does not publish a sale listing.
            </p>
          </aside>
        </div>
      )}
      {proposal && (
        <MutationReview
          proposal={proposal}
          onClose={() => setProposal(null)}
          onSuccess={() => setProposal(null)}
        />
      )}
    </>
  );
}
type TextField =
  | "stockNumber"
  | "make"
  | "model"
  | "year"
  | "trim"
  | "mileageKm"
  | "engineCapacityCc"
  | "engineCode"
  | "cylinders"
  | "engineSize"
  | "color"
  | "doors"
  | "seats"
  | "vin"
  | "chassisNumber"
  | "registrationNumber"
  | "acquisitionPrice"
  | "acquiredAt";
function ImportedPhotoPreview({ file }: { file: File }) {
  const image = useRef<HTMLImageElement>(null);
  useEffect(() => {
    const element = image.current;
    if (!element) return;
    const url = URL.createObjectURL(file);
    element.src = url;
    return () => {
      element.removeAttribute("src");
      URL.revokeObjectURL(url);
    };
  }, [file]);
  return (
    // Local previews never leave this device until staff prepare the photo.
    // eslint-disable-next-line @next/next/no-img-element
    <img ref={image} alt={`Preview of ${file.name}`} width={72} height={54} />
  );
}
function CreationForm({
  owner,
  role,
  branchId,
  branchName,
  includeCost,
  draft,
  disabled,
  onReview,
  onFolderPhotosChange,
  folderPhotos,
  onReviewBatch,
}: {
  owner: string;
  role: string;
  branchId?: string;
  branchName?: string;
  includeCost: boolean;
  draft: string;
  disabled: boolean;
  onReview: (values: VehicleRecordValues) => Promise<void>;
  onFolderPhotosChange: (files: File[]) => void;
  folderPhotos: File[];
  onReviewBatch: (items: ReviewedBatchVehicle[]) => Promise<void>;
}) {
  const savedDraft =
    draftIdentity() === `${owner}:${role}`
      ? readDraft(draftKey(`${owner}:${role}`, "/admin/vehicles/new", draft))
      : {};
  const savedBranch = savedDraft["vehicle-record-branch:0"];
  const initialBranch =
    branchId ??
    (typeof savedBranch === "string" && z.uuid().safeParse(savedBranch).success
      ? savedBranch
      : undefined);
  const form = useForm<VehicleRecordValues>({
    resolver: zodResolver(recordSchema),
    defaultValues: vehicleDefaults(undefined, initialBranch),
    shouldFocusError: false,
  });
  useEffect(() => {
    if (!form.getValues("stockNumber"))
      form.setValue("stockNumber", newVehicleLotNumber(), { shouldValidate: true });
  }, [form]);
  const [importMessage, setImportMessage] = useState("");
  const [vehicleText, setVehicleText] = useState("");
  const [pendingImportedText, setPendingImportedText] = useState<{
    text: string;
    source: "Drive" | "folder" | "WhatsApp";
  } | null>(null);
  const [folderGroups, setFolderGroups] = useState<VehicleFolderGroup[]>([]);
  const [folderGroupIndex, setFolderGroupIndex] = useState("");
  const [folderPreviews, setFolderPreviews] = useState<VehicleFolderPreview[]>([]);
  const [folderPreviewMessage, setFolderPreviewMessage] = useState("");
  const folderScan = useRef(0);
  const driveRevision = useRef(0);
  const photoRevision = useRef(0);
  const drivePhotoRevision = useRef(0);
  const textRevision = useRef(0);
  function selectPhotos(files: File[]) {
    photoRevision.current++;
    onFolderPhotosChange(files);
  }
  const folderPicker = useRef<HTMLInputElement>(null);
  const importPanel = useRef<HTMLDetailsElement>(null);
  const canChooseFolder = useSyncExternalStore(
    subscribeFolderSupport,
    folderSupport,
    serverFolderSupport,
  );
  useEffect(() => {
    if (window.location.hash === "#vehicle-import" && importPanel.current)
      importPanel.current.open = true;
  }, []);
  useEffect(() => {
    if (folderPicker.current) folderPicker.current.webkitdirectory = true;
  }, [canChooseFolder]);
  useEffect(() => {
    if (disabled) textRevision.current++;
  }, [disabled]);
  useEffect(() => {
    const scanRef = folderScan;
    const clearFolderSelection = () => {
      folderScan.current++;
      setFolderPreviews([]);
      setFolderPreviewMessage("");
      textRevision.current++;
      setFolderGroups([]);
      setFolderGroupIndex("");
      setPendingImportedText(null);
    };
    window.addEventListener(SESSION_CHANGED, clearFolderSelection);
    return () => {
      scanRef.current++;
      window.removeEventListener(SESSION_CHANGED, clearFolderSelection);
    };
  }, []);
  function identityConflicts(result: ReturnType<typeof parseVehicleText>) {
    const identity = ["make", "model", "year"] as const;
    const normalize = (value: string) =>
      value
        .normalize("NFKC")
        .toLowerCase()
        .replace(/[\s-]+/g, "");
    const existingIdentity = identity.some((field) => !!form.getValues(field)?.trim());
    return identity.some((field) => {
      const current = form.getValues(field),
        incoming = result.fields[field];
      return (
        (existingIdentity && result.conflicts.includes(field)) ||
        (!!current?.trim() && !!incoming && normalize(current) !== normalize(incoming))
      );
    });
  }
  function fillSuggestions(text: string) {
    const result = parseVehicleText(text);
    if (identityConflicts(result))
      return { added: 0, conflicts: result.conflicts.length + 1 };
    const entries = Object.entries(result.fields) as [VehicleTextField, string][];
    let added = 0;
    for (const [field, value] of entries) {
      if (field !== "stockNumber" && !form.getValues(field)?.trim()) {
        form.setValue(field, value, { shouldDirty: true, shouldValidate: true });
        added++;
      }
    }
    if (result.features.length && !form.getValues("features").length) {
      form.setValue(
        "features",
        result.features.map((value) => ({ value })),
        {
          shouldDirty: true,
          shouldValidate: true,
        },
      );
      added += result.features.length;
    }
    return { added, conflicts: result.conflicts.length };
  }
  async function importVehicleFolder(files: File[]) {
    const revision = ++textRevision.current;
    const images = files.filter((file) =>
      ["image/jpeg", "image/png", "image/webp"].includes(file.type),
    );
    const texts = files.filter((file) => file.name.toLowerCase().endsWith(".txt"));
    if (images.length > 20) {
      setImportMessage(
        "Choose a folder with no more than 20 photos. The previous selection was kept.",
      );
      return;
    }
    try {
      images.forEach((file) => validateAssetFile(file, "IMAGE"));
    } catch (failure) {
      setImportMessage(
        failure instanceof Error ? failure.message : "Choose supported photos.",
      );
      return;
    }
    const photoSelectionRevision = photoRevision.current;
    const selectedLabel = `${images.length} ${images.length === 1 ? "photo" : "photos"} selected.`;
    if (texts.length === 1 && texts[0].size <= 16384) {
      try {
        const content = await texts[0].text();
        if (
          revision !== textRevision.current ||
          photoSelectionRevision !== photoRevision.current ||
          draftIdentity() !== `${owner}:${role}`
        )
          return;
        if (identityConflicts(parseVehicleText(content))) {
          setImportMessage(
            "The folder describes a different vehicle. Your current details and photos were kept.",
          );
          return;
        }
        setPendingImportedText(null);
        selectPhotos(images);
        if (vehicleText.trim()) {
          setPendingImportedText({ text: content, source: "folder" });
          setImportMessage(
            `${selectedLabel} Your existing source text was kept; choose whether to use the selected folder text.`,
          );
          return;
        }
        setPendingImportedText(null);
        setVehicleText(content);
        const suggestion = fillSuggestions(content);
        setImportMessage(
          `${selectedLabel} ${suggestion.added} suggested details filled. ${suggestion.conflicts ? "Conflicting details were skipped. " : ""}Review the vehicle information. Photos stay on this device until you prepare them after saving.`,
        );
      } catch {
        setImportMessage(
          "The folder text could not be read. Your current details and photos were kept.",
        );
      }
    } else {
      setPendingImportedText(null);
      selectPhotos(images);
      setImportMessage(
        `${selectedLabel} ${texts.length > 1 ? "Choose one text file below." : texts.length === 1 ? "The text file is larger than 16 KB; choose a smaller file below." : "Paste or choose the vehicle details below."} Photos stay on this device until you prepare them after saving.`,
      );
    }
  }
  const input = (name: TextField, label: string, max: number) => {
    const error = form.formState.errors[name];
    return (
      <div className="field" key={name}>
        <label htmlFor={`vehicle-record-${name}`}>{label}</label>
        <input
          id={`vehicle-record-${name}`}
          {...form.register(name)}
          readOnly={name === "stockNumber"}
          data-draft-readonly={name === "stockNumber" ? "" : undefined}
          data-draft-context={name === "stockNumber" ? "" : undefined}
          type={name === "acquiredAt" ? "datetime-local" : "text"}
          maxLength={max}
          inputMode={
            name === "acquisitionPrice"
              ? "decimal"
              : ["year", "mileageKm", "doors", "seats"].includes(name)
                ? "numeric"
                : "text"
          }
          autoComplete="off"
          aria-invalid={!!error}
          aria-describedby={error ? `vehicle-record-${name}-error` : undefined}
        />
        {error && (
          <p className="field-error" role="alert" id={`vehicle-record-${name}-error`}>
            {error.message}
          </p>
        )}
      </div>
    );
  };
  const select = (name: keyof typeof vehicleEnums, label: string) => {
    const error = form.formState.errors[name];
    return (
      <div className="field" key={name}>
        <label htmlFor={`vehicle-record-${name}`}>
          {label}
          {name === "condition" ? "" : " (optional)"}
        </label>
        <select
          id={`vehicle-record-${name}`}
          {...form.register(name)}
          aria-invalid={!!error}
          aria-describedby={error ? `vehicle-record-${name}-error` : undefined}
        >
          {name !== "condition" && <option value="">Not set</option>}
          {vehicleEnums[name].map((value) => (
            <option key={value} value={value}>
              {vehicleLabel(value)}
            </option>
          ))}
        </select>
        {error && (
          <p className="field-error" role="alert" id={`vehicle-record-${name}-error`}>
            {error.message}
          </p>
        )}
      </div>
    );
  };
  const group = (number: number, title: string, children: React.ReactNode) => (
    <section className="vc-group" aria-labelledby={`vc-group-${number}`}>
      <h2 id={`vc-group-${number}`}>
        <span aria-hidden="true">{number}</span>
        {title}
      </h2>
      <div className="vc-fields">{children}</div>
    </section>
  );
  return (
    <form
      data-draft-key={draft}
      className="vc-editor"
      noValidate
      onSubmit={form.handleSubmit(onReview, (errors) => {
        const order: (keyof VehicleRecordValues)[] = [
          "branchId",
          "stockNumber",
          "make",
          "model",
          "year",
          "trim",
          "condition",
          "mileageKm",
          "transmission",
          "fuelType",
          "bodyType",
          "driveType",
          "manufactureCountryCode",
          "powertrain",
          "engineCapacityCc",
          "features",
          "engineDetails",
          "engineCode",
          "cylinders",
          "ownerReportedCondition",
          "ownerReportedIssues",
          "engineSize",
          "color",
          "doors",
          "seats",
          "vin",
          "chassisNumber",
          "registrationNumber",
          "acquisitionPrice",
          "acquiredAt",
        ];
        const first = order.find((name) => errors[name]);
        if (first === "features") {
          const index = form
            .getValues("features")
            .findIndex((_, i) => errors.features?.[i]?.value);
          form.setFocus(`features.${Math.max(index, 0)}.value`);
        } else if (first) form.setFocus(first);
      })}
    >
      <fieldset disabled={disabled}>
        <legend className="sr-only">New vehicle details</legend>
        <details
          id="vehicle-import"
          ref={importPanel}
          className="vc-import"
          data-no-draft
        >
          <summary>Import vehicle details and photos</summary>
          <p>
            Paste details for one vehicle, or choose a text file from your device.
            Labelled details and some familiar vehicle descriptions can suggest values.
            Under Features: use a bullet for each item. Only empty fields are filled;
            check every suggestion. WhatsApp export timestamps and sender names are
            ignored when recognised. Source text is not saved as a draft. Add the asking
            price later in the listing.
          </p>
          {role !== "STAFF" && (
            <VehicleIntakeInbox
              owner={owner}
              role={role}
              disabled={disabled}
              onUsePhotos={(photos) => {
                const queue = [...folderPhotos],
                  added: string[] = [],
                  duplicates: string[] = [],
                  full: string[] = [];
                for (const { id, file } of photos) {
                  if (queue.some((existing) => existing.name === file.name))
                    duplicates.push(id);
                  else if (queue.length >= 20) full.push(id);
                  else {
                    queue.push(file);
                    added.push(id);
                  }
                }
                if (added.length) selectPhotos(queue);
                return { added, duplicates, full };
              }}
              onUseText={(text) => {
                textRevision.current++;
                if (vehicleText.trim()) {
                  setPendingImportedText({ text, source: "WhatsApp" });
                  setImportMessage(
                    "Your existing source text was kept. Choose whether to use the selected WhatsApp message.",
                  );
                  return;
                }
                setPendingImportedText(null);
                setVehicleText(text);
                const suggestion = fillSuggestions(text);
                setImportMessage(
                  `${suggestion.added} suggested details filled. ${suggestion.conflicts ? "Conflicting details were skipped. " : ""}Review everything before saving.`,
                );
              }}
            />
          )}
          <GoogleDriveImport
            disabled={disabled}
            onBegin={() => {
              driveRevision.current = textRevision.current;
              drivePhotoRevision.current = photoRevision.current;
            }}
            onFoldersImported={({ groups, ignored }) => {
              if (draftIdentity() !== `${owner}:${role}`) return;
              if (
                driveRevision.current !== textRevision.current ||
                drivePhotoRevision.current !== photoRevision.current
              ) {
                setImportMessage(
                  "The vehicle details or photos changed while Drive was open. Your draft was kept; choose the Drive folder again.",
                );
                return;
              }
              const scan = ++folderScan.current;
              textRevision.current++;
              setFolderPreviews([]);
              setFolderPreviewMessage("");
              if (groups.length === 1) {
                setFolderGroups([]);
                void importVehicleFolder(groups[0]!.files).then(() => {
                  if (ignored && draftIdentity() === `${owner}:${role}`)
                    setImportMessage(
                      (current) =>
                        `${current} ${ignored} unsupported files were skipped.`,
                    );
                });
                return;
              }
              setFolderGroups(groups);
              setFolderGroupIndex("");
              void previewVehicleFolders(groups).then(
                (previews) => {
                  if (
                    scan === folderScan.current &&
                    draftIdentity() === `${owner}:${role}`
                  )
                    setFolderPreviews(previews);
                },
                () => {
                  if (
                    scan === folderScan.current &&
                    draftIdentity() === `${owner}:${role}`
                  )
                    setFolderPreviewMessage(
                      "The folder preview could not be prepared. Choose a smaller selection.",
                    );
                },
              );
              setImportMessage(
                `Drive folders are ready for review.${ignored ? ` ${ignored} unsupported files were skipped.` : ""} No vehicles or photos have been saved.`,
              );
            }}
            onImported={({ photos, text }) => {
              if (draftIdentity() !== `${owner}:${role}`) return;
              if (
                driveRevision.current !== textRevision.current ||
                drivePhotoRevision.current !== photoRevision.current
              ) {
                setImportMessage(
                  "The vehicle details or photos changed while Drive was open. Your draft was kept; choose the Drive files again.",
                );
                return;
              }
              textRevision.current++;
              if (text !== undefined && identityConflicts(parseVehicleText(text))) {
                setImportMessage(
                  "The Drive selection describes a different vehicle. Your current details and photos were kept.",
                );
                return;
              }
              setPendingImportedText(null);
              if (photos.length) selectPhotos(photos);
              if (text !== undefined && vehicleText.trim()) {
                setPendingImportedText({ text, source: "Drive" });
                setImportMessage(
                  "Drive files are ready. Your existing source text was kept; choose whether to use the selected Drive text.",
                );
              } else if (text !== undefined) {
                setPendingImportedText(null);
                setVehicleText(text);
                const suggestion = fillSuggestions(text);
                setImportMessage(
                  `Drive files are ready. ${suggestion.added} suggested details filled. ${suggestion.conflicts ? "Conflicting details were skipped. " : ""}Review everything before saving.`,
                );
              } else {
                setImportMessage(
                  `${photos.length} Drive photos selected. Review the vehicle before saving; photos are not yet uploaded.`,
                );
              }
            }}
          />
          {pendingImportedText !== null && (
            <button
              type="button"
              className="button secondary"
              onClick={() => {
                textRevision.current++;
                setVehicleText(pendingImportedText.text);
                const suggestion = fillSuggestions(pendingImportedText.text);
                setPendingImportedText(null);
                setImportMessage(
                  `${pendingImportedText.source === "folder" ? "Folder" : pendingImportedText.source} text loaded. ${suggestion.added} suggested details filled. ${suggestion.conflicts ? "Conflicting details were skipped. " : ""}Review everything before saving.`,
                );
              }}
            >
              Use selected {pendingImportedText.source} text
            </button>
          )}
          {(canChooseFolder || folderGroups.length > 1) && (
            <>
              {canChooseFolder && (
                <>
                  <label htmlFor="vehicle-draft-folder">Choose a vehicle folder</label>
                  <input
                    ref={folderPicker}
                    id="vehicle-draft-folder"
                    type="file"
                    multiple
                    onChange={async (event) => {
                      const files = Array.from(event.currentTarget.files ?? []);
                      event.currentTarget.value = "";
                      if (!files.length) return;
                      const scan = ++folderScan.current;
                      setFolderPreviews([]);
                      setFolderPreviewMessage("");
                      const groups = groupVehicleFolders(files);
                      if (groups.length > 1) {
                        textRevision.current++;
                        setFolderGroups(groups);
                        setFolderGroupIndex("");
                        void previewVehicleFolders(groups).then(
                          (previews) => {
                            if (
                              scan === folderScan.current &&
                              draftIdentity() === `${owner}:${role}`
                            )
                              setFolderPreviews(previews);
                          },
                          () => {
                            if (
                              scan === folderScan.current &&
                              draftIdentity() === `${owner}:${role}`
                            )
                              setFolderPreviewMessage(
                                "Preview up to 30 folders at a time; you can still choose a folder below.",
                              );
                          },
                        );
                        setImportMessage(
                          "Several folders were found. Choose one vehicle folder to continue; your current selection was kept.",
                        );
                        return;
                      }
                      setFolderGroups([]);
                      await importVehicleFolder(files);
                    }}
                  />
                </>
              )}
              {folderGroups.length > 1 && (
                <div>
                  <p>
                    Review the folder summaries before choosing a vehicle. Suggestions are
                    unverified.
                  </p>
                  {folderPreviewMessage && <p role="status">{folderPreviewMessage}</p>}
                  {folderPreviews.length > 0 && (
                    <ul aria-label="Vehicle folder previews">
                      {folderPreviews.map((preview, index) => (
                        <li key={index}>
                          <strong>{preview.name}</strong>:{" "}
                          {[
                            preview.fields.year,
                            preview.fields.make,
                            preview.fields.model,
                          ]
                            .filter(Boolean)
                            .join(" ") || "Vehicle details not recognized"}
                          ; {preview.photos} {preview.photos === 1 ? "photo" : "photos"}.
                          {preview.fields.stockNumber && (
                            <>
                              {" "}
                              Source reference (not used as lot number):{" "}
                              {preview.fields.stockNumber}.
                            </>
                          )}
                          {preview.warnings.length > 0 && (
                            <span> {preview.warnings.join(" ")}</span>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}{" "}
                  {folderPreviews.length === folderGroups.length &&
                    folderGroups.length > 1 && (
                      <VehicleBatchDraftReview
                        key={folderScan.current}
                        groups={folderGroups}
                        previews={folderPreviews}
                        branchId={form.watch("branchId")}
                        includeCost={includeCost}
                        onReviewBatch={(items) => void onReviewBatch(items)}
                      />
                    )}{" "}
                  <label htmlFor="vehicle-folder-group">Choose one vehicle folder</label>
                  <select
                    id="vehicle-folder-group"
                    value={folderGroupIndex}
                    onChange={(event) => setFolderGroupIndex(event.target.value)}
                  >
                    <option value="">Choose a folder</option>
                    <option value="all">All folders belong to one vehicle</option>
                    {folderGroups.map((group, index) => (
                      <option value={String(index)} key={index}>
                        {group.name} ({group.files.length} files)
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    className="button secondary"
                    disabled={folderGroupIndex === ""}
                    onClick={() => {
                      const files =
                        folderGroupIndex === "all"
                          ? folderGroups.flatMap((group) => group.files)
                          : folderGroups[Number(folderGroupIndex)]?.files;
                      if (!files) return;
                      folderScan.current++;
                      setFolderPreviews([]);
                      setFolderGroups([]);
                      setFolderGroupIndex("");
                      void importVehicleFolder(files);
                    }}
                  >
                    Use this vehicle folder
                  </button>
                </div>
              )}{" "}
              <p>
                Select a vehicle folder containing photos and, optionally, one text file.
                If subfolders are photo categories for the same vehicle, you can choose
                all folders. Files stay in memory; reselect them if you reload.
              </p>
            </>
          )}
          {folderPhotos.length > 0 && (
            <section
              className="vc-selected-photos"
              aria-labelledby="vc-selected-photos-title"
            >
              <h3 id="vc-selected-photos-title">
                Selected photos ({folderPhotos.length})
              </h3>
              <p>
                Review these photos now. They are not uploaded until you prepare them
                after saving.
              </p>
              <ul aria-label="Photos selected for this vehicle">
                {folderPhotos.map((file, index) => (
                  <li key={`${file.name}-${file.size}-${file.lastModified}-${index}`}>
                    <ImportedPhotoPreview file={file} />
                    <span>{file.name}</span>
                    <button
                      type="button"
                      className="button secondary"
                      aria-label={`Remove ${file.name} from selected photos`}
                      onClick={() =>
                        selectPhotos(
                          folderPhotos.filter((_, position) => position !== index),
                        )
                      }
                    >
                      Remove
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <label htmlFor="vehicle-text-file">
            Choose a text file (replaces the text below)
          </label>
          <input
            id="vehicle-text-file"
            type="file"
            accept=".txt,text/plain"
            onChange={async (event) => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = "";
              if (!file) return;
              const revision = ++textRevision.current;
              if (file.size > 16384) {
                setImportMessage(
                  "Choose a text file no larger than 16 KB. Your current text was kept.",
                );
                return;
              }
              try {
                const content = await file.text();
                if (
                  revision !== textRevision.current ||
                  draftIdentity() !== `${owner}:${role}`
                )
                  return;
                setPendingImportedText(null);
                setVehicleText(content);
                setImportMessage(
                  "Text loaded on this device. Review it before filling fields.",
                );
              } catch {
                setImportMessage(
                  "The file could not be read. Your current text was kept.",
                );
              }
            }}
          />
          <label htmlFor="vehicle-text-intake">Vehicle details</label>
          <textarea
            id="vehicle-text-intake"
            value={vehicleText}
            maxLength={16384}
            rows={6}
            onChange={(event) => {
              textRevision.current++;
              setPendingImportedText(null);
              setVehicleText(event.target.value);
            }}
          />
          <button
            type="button"
            className="button secondary"
            onClick={() => {
              const { added, conflicts } = fillSuggestions(vehicleText);
              setImportMessage(
                `Added ${added} suggested ${added === 1 ? "detail" : "details"} to empty fields. ` +
                  (conflicts ? "Conflicting details were skipped. " : "") +
                  "Check the condition and all supplied details before saving.",
              );
            }}
          >
            Fill empty fields
          </button>
          {importMessage && (
            <p className="vc-import-status" role="status">
              {importMessage}
            </p>
          )}
        </details>
        {group(
          1,
          "Vehicle identity",
          <>
            {branchId ? (
              <div className="vc-assigned">
                <input type="hidden" {...form.register("branchId")} />
                <span>Workshop branch</span>
                <p>{branchName ?? "Your assigned workshop branch"}</p>
                <small>Your current assigned active branch will be used.</small>
              </div>
            ) : (
              <div className="field">
                <label htmlFor="vehicle-record-branch">Workshop branch</label>
                <Controller
                  name="branchId"
                  control={form.control}
                  render={({ field }) => (
                    <AdminBranchPicker
                      id="vehicle-record-branch"
                      value={field.value}
                      onChange={field.onChange}
                      inputRef={field.ref}
                      error={form.formState.errors.branchId?.message}
                    />
                  )}
                />
              </div>
            )}
            {input("stockNumber", "Lot number", 40)}
            <p className="vc-field-note">
              A unique lot number is generated for this vehicle. Complete the branch,
              make, model, year and condition.
            </p>
            {input("make", "Make", 80)}
            {input("model", "Model", 80)}
            {input("year", "Model year", 4)}
            {input("trim", "Trim (optional)", 80)}
            {select("condition", "Condition")}
          </>,
        )}
        {group(
          2,
          "Specifications",
          <>
            {input("mileageKm", "Mileage (optional, km)", 8)}
            <div className="field">
              <label htmlFor="vehicle-record-manufactureCountryCode">
                Final assembly country (optional)
              </label>
              <Controller
                name="manufactureCountryCode"
                control={form.control}
                render={({ field, fieldState }) => (
                  <>
                    <CountryField
                      id="vehicle-record-manufactureCountryCode"
                      value={field.value}
                      onChange={field.onChange}
                      inputRef={field.ref}
                      onBlur={field.onBlur}
                      invalid={!!fieldState.error}
                      describedBy="vc-country-hint"
                    />
                    {fieldState.error && (
                      <p role="alert" className="field-error">
                        {fieldState.error.message}
                      </p>
                    )}
                  </>
                )}
              />
              <small id="vc-country-hint">
                Use documented final assembly country. Leave unknown origin blank.
              </small>
            </div>
            <VehicleEngineFields form={form} />
            <VehicleFeatureFields form={form} />
            {select("bodyType", "Body type")}
            <VehicleOwnerFields form={form} />
            {input("color", "Colour (optional)", 40)}
            {input("doors", "Doors (optional)", 2)}
            {input("seats", "Seats (optional)", 3)}
          </>,
        )}
        {group(
          3,
          "Identifiers",
          <>
            {input("vin", "VIN (optional)", 17)}
            {input("chassisNumber", "Chassis number (optional)", 80)}
            {input("registrationNumber", "Registration number (optional)", 80)}
          </>,
        )}
        {group(
          4,
          "Acquisition",
          <>
            {includeCost &&
              input("acquisitionPrice", "Acquisition cost (optional, NGN)", 17)}
            {input("acquiredAt", "Acquired at (optional, Lagos time)", 16)}
          </>,
        )}
        <div className="vc-footer">
          <Link className="vc-back" href="/admin/vehicles">
            <ArrowLeft size={16} aria-hidden="true" />
            Back to vehicle stock
          </Link>
          <button className="button">
            Review new vehicle
            <ArrowRight size={16} aria-hidden="true" />
          </button>
        </div>
      </fieldset>
    </form>
  );
}
