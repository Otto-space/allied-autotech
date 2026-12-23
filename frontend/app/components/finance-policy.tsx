"use client";
import { useEffect, useRef, useState } from "react";
import { apiRequest, ApiError } from "@/lib/api/client";
import { parseOwnStaffProfile } from "@/lib/api/capability-schemas";
import type { RequestBody } from "@/lib/api/contracts";
import {
  financeSettingsSchema,
  financeApprovalSettingsSchema,
  type PolicyVersion,
} from "@/lib/api/policy-schemas";
import { useResource } from "@/lib/api/use-resource";
import { lagosDateTime } from "@/lib/forms/vehicle-condition";
import { formatBusinessDate } from "@/lib/format/date";
import { useAccountSession } from "./dashboard-shell";
import { Feedback } from "./feedback";
import { MutationReview, type MutationProposal } from "./mutation-review";

import {
  parseFinanceWorkspace,
  validateFinanceReceipt,
  type FinanceWorkspace,
} from "@/lib/admin/work-finance-policy";
import {
  readFinancePolicyPending,
  markFinancePolicyPending,
  clearFinancePolicyPending,
  financePolicyFingerprint,
  redactFinancePolicyChanges,
  type FinancePolicyPending,
} from "@/lib/admin/work-finance-policy-pending";
import {
  draftIdentity,
  draftKey,
  forgetDraft,
  cancelDraftSubmission,
} from "@/lib/forms/drafts";

type FinanceInput = Extract<RequestBody<"/admin/policies", "post">, { kind: "FINANCE" }>;
const approvalSourceDefault =
  "Management approval communicated to the project coordinator on 17 December 2026.";
const approvalEvidenceDefault =
  "The project coordinator reports that the Managing Director (Chinwi Osaro) and Accounts (Chider Mbachu) approved Financial and Commercial Operations Policy v1.2.2 and instructed the team to proceed. This is a staging policy record only; it is not a signed statutory or legal certificate.";

const invoiceFields = [
  {
    name: "invoiceName",
    label: "Trading name (staging preview)",
    min: 2,
    max: 200,
    optional: false,
  },
  {
    name: "invoiceAddress",
    label: "Operating address (staging preview)",
    min: 10,
    max: 500,
    optional: false,
  },
  { name: "paymentTerms", label: "Payment terms", min: 10, max: 1000, optional: false },
  {
    name: "invoiceTaxId",
    label: "Verified Tax ID (optional until supplied)",
    min: 2,
    max: 80,
    optional: true,
  },
  {
    name: "invoiceCacNumber",
    label: "Verified CAC number (optional until supplied)",
    min: 2,
    max: 80,
    optional: true,
  },
] as const;
function PolicyFacts({ row }: { row: PolicyVersion }) {
  const settings = financeSettingsSchema.safeParse(row.settings);
  if (!settings.success)
    return (
      <p>
        This draft or older version does not contain all settings required by the current
        approval form.
      </p>
    );
  return (
    <div className="finance-facts">
      <dl>
        {invoiceFields.map(({ name, label }) => (
          <div key={name}>
            <dt>{label}</dt>
            <dd>{settings.data[name] ?? "Not recorded in this version"}</dd>
          </div>
        ))}
      </dl>
      <dl>
        <div>
          <dt>VAT</dt>
          <dd>7.5% only on standard-rated supplies; prices remain VAT-exclusive</dd>
        </div>
        <div>
          <dt>VAT classification</dt>
          <dd>Line-level: standard-rated 7.5%, zero-rated 0%, exempt, or unclassified</dd>
        </div>
        <div>
          <dt>Statutory invoice readiness</dt>
          <dd>
            {row.approvalStatus === "APPROVED" &&
            settings.data.statutoryInvoiceReady === true &&
            settings.data.statutoryEvidenceSha256 &&
            settings.data.invoiceTaxId &&
            settings.data.invoiceCacNumber
              ? "Approved — statutory evidence reviewed independently"
              : settings.data.statutoryEvidenceSha256
                ? "Evidence recorded — independent final approval required"
                : "Blocked — supplier legal identity, Tax ID, CAC, tax classification, supply-date rules and NRS fiscalisation require verification"}
          </dd>
        </div>
        {settings.data.statutoryEvidenceSha256 && (
          <div>
            <dt>Statutory evidence SHA-256</dt>
            <dd className="break-all">{settings.data.statutoryEvidenceSha256}</dd>
          </div>
        )}
        <div>
          <dt>Discounts</dt>
          <dd>Applied before VAT</dd>
        </div>
        <div>
          <dt>Rounding</dt>
          <dd>Half-up to nearest kobo per relevant tax bucket/order</dd>
        </div>
        <div>
          <dt>Delivery</dt>
          <dd>Collection-only; delivery disabled</dd>
        </div>
      </dl>
    </div>
  );
}
function FinanceHistory({ history }: { history: PolicyVersion[] }) {
  return (
    <details className="finance-history">
      <summary>Financial policy history</summary>
      <p>
        Latest 100 recorded versions, newest version first. Effective time determines
        which policy applies.
      </p>
      {history.length === 0 && <p>No financial policy has been recorded.</p>}
      {history.map((row) => (
        <details key={row.id} className="finance-version">
          <summary>
            <strong>Version {row.version}</strong>
            <span>
              {row.approvalStatus === "APPROVED"
                ? "Approved"
                : row.approvalStatus.replaceAll("_", " ").toLowerCase()}
            </span>
            <span>Effective {formatBusinessDate(row.effectiveAt)}</span>
          </summary>
          <p>Recorded {formatBusinessDate(row.recordedAt)}</p>
          <PolicyFacts row={row} />
          <p>Approval source: {row.source}</p>
          <p>Approval record: {row.approvalEvidence ?? "Not recorded"}</p>
        </details>
      ))}
    </details>
  );
}
function CurrentPolicy({ state }: { state: FinanceWorkspace }) {
  return (
    <>
      <section className="finance-current" aria-labelledby="finance-current-title">
        <div className="finance-section-heading">
          <h2 id="finance-current-title">Current policy</h2>
          {state.current && (
            <span
              className={
                state.current.approvalStatus === "APPROVED"
                  ? "finance-approved"
                  : "finance-draft"
              }
            >
              {state.current.approvalStatus === "APPROVED"
                ? "Approved"
                : "Approval not recorded"}
            </span>
          )}
        </div>
        {state.current ? (
          <>
            <p className="finance-meta">
              Version {state.current.version} · Effective{" "}
              {formatBusinessDate(state.current.effectiveAt)}
            </p>
            <PolicyFacts row={state.current} />
          </>
        ) : (
          <p>No financial policy is effective at this check.</p>
        )}
        <p className="finance-checked">
          Checked {formatBusinessDate(state.evaluatedAt)}. Refresh to check for scheduled
          changes.
        </p>
      </section>
      <dl className="finance-schedule">
        <div>
          <dt>Next scheduled</dt>
          <dd>
            {state.nextScheduled
              ? "Version " +
                state.nextScheduled.version +
                " · " +
                formatBusinessDate(state.nextScheduled.effectiveAt)
              : "No scheduled version"}
          </dd>
        </div>
        <div>
          <dt>Latest recorded</dt>
          <dd>
            {state.latest
              ? "Latest recorded version: " + state.latest.version + "."
              : "No versions recorded"}
          </dd>
        </div>
      </dl>
    </>
  );
}
class PreflightError extends ApiError {
  constructor() {
    super(409, {
      error: {
        code: "CONFLICT",
        message:
          "No approval was sent. Close this review, refresh the policy and review your draft.",
      },
    });
  }
}
function FinanceEditor({
  canApprove,
  refreshPermission,
  owner,
  role,
  onDenied,
}: {
  canApprove: boolean;
  refreshPermission: () => void;
  owner: string;
  role: string;
  onDenied: () => void;
}) {
  const record = useResource("/staff/finance-policy/current", parseFinanceWorkspace);
  const [proposal, setProposal] = useState<MutationProposal | null>(null);
  const [validation, setValidation] = useState<string>();
  const [invalidField, setInvalidField] = useState<string>();
  const [message, setMessage] = useState<string>();
  const [success, setSuccess] = useState<string>();
  const reviewButton = useRef<HTMLButtonElement>(null);
  const focusAfterReview = useRef(false);
  const [pending, setPending] = useState<FinancePolicyPending>();
  const [ready, setReady] = useState(false);
  const [recovery, setRecovery] = useState<FinanceWorkspace>();
  const [acknowledged, setAcknowledged] = useState(false);
  const [recovering, setRecovering] = useState(false);
  const [recoveryError, setRecoveryError] = useState<string>();
  const [formRevision, setFormRevision] = useState(0);
  const [savedPolicy, setSavedPolicy] = useState<PolicyVersion>();
  const active = useRef(true),
    request = useRef<AbortController | null>(null),
    flight = useRef(false);
  const latest = record.data?.latest;
  const previous = financeSettingsSchema.safeParse(
    savedPolicy?.settings ?? latest?.settings,
  );
  const disabled =
    !canApprove ||
    !ready ||
    record.loading ||
    record.refreshing ||
    !!record.error ||
    !!record.refreshError ||
    !record.data ||
    !!proposal ||
    !!pending;
  useEffect(() => {
    if (proposal || (!success && record.loading) || !focusAfterReview.current) return;
    const frame = requestAnimationFrame(() => {
      if (success) document.getElementById("finance-success-title")?.focus();
      else if (pending) document.getElementById("finance-recovery-title")?.focus();
      else reviewButton.current?.focus();
      focusAfterReview.current = false;
    });
    return () => cancelAnimationFrame(frame);
  }, [proposal, record.loading, pending, success]);
  useEffect(() => {
    active.current = true;
    queueMicrotask(() => {
      if (active.current) {
        setPending(readFinancePolicyPending(owner, role));
        setReady(true);
      }
    });
    return () => {
      active.current = false;
      request.current?.abort();
    };
  }, [owner, role]);
  useEffect(() => {
    if (record.denied) onDenied();
  }, [record.denied, onDenied]);
  function identity(signal?: AbortSignal) {
    if (!active.current || signal?.aborted || draftIdentity() !== owner + ":" + role)
      throw Error("Financial policy account changed");
  }
  function denied(error: unknown) {
    if (error instanceof ApiError && [401, 403, 404].includes(error.status)) {
      onDenied();
      return true;
    }
    return false;
  }
  async function fresh(signal: AbortSignal, publish = false) {
    const profile = parseOwnStaffProfile(
      (await apiRequest("/staff/profile", { signal })).data,
    );
    identity(signal);
    if (
      profile.id !== owner ||
      profile.role !== role ||
      profile.status !== "ACTIVE" ||
      (!profile.capabilities.includes("FINANCE_POLICY_APPROVE") &&
        (publish || role !== "SUPER_ADMIN"))
    )
      throw new ApiError(403, { error: { code: "FORBIDDEN" } });
    const state = parseFinanceWorkspace(
      (await apiRequest("/staff/finance-policy/current", { signal })).data,
    );
    identity(signal);
    return state;
  }
  async function inspectRecovery() {
    setRecovery(undefined);
    setAcknowledged(false);
    setRecoveryError(undefined);
    setRecovering(true);
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    try {
      setRecovery(await fresh(controller.signal));
    } catch (error) {
      if (active.current && !denied(error))
        setRecoveryError(
          "Current policy could not be checked. The approval remains locked.",
        );
    } finally {
      if (active.current) setRecovering(false);
    }
  }
  function invalid(message: string, field: string) {
    setValidation(message);
    setInvalidField(field);
    document.getElementById(`finance-${field}`)?.focus();
  }
  function review(form: FormData, submittedAt: number) {
    if (disabled) return;
    setValidation(undefined);
    setInvalidField(undefined);
    setRecovery(undefined);
    setAcknowledged(false);
    setMessage(undefined);
    setSuccess(undefined);
    const statutoryEvidenceSha256 = String(form.get("statutoryEvidenceSha256") ?? "")
      .trim()
      .toLowerCase();
    const statutoryInvoiceReady = form.get("statutoryInvoiceReady") === "on";
    const statutoryReview = statutoryEvidenceSha256 !== "" || statutoryInvoiceReady;
    if (statutoryReview && !/^[a-f0-9]{64}$/.test(statutoryEvidenceSha256)) {
      invalid(
        "Enter the exact SHA-256 of the verified company approval document.",
        "statutoryEvidenceSha256",
      );
      return;
    }
    if (statutoryInvoiceReady && latest?.approvedByUserId === owner) {
      invalid(
        "A different authorized account must complete the independent approval.",
        "statutoryEvidenceSha256",
      );
      return;
    }
    const settings = financeApprovalSettingsSchema.safeParse({
      vatBasisPoints: 750,
      pricesIncludeVat: false,
      rounding: "HALF_UP_MINOR_UNIT",
      discountTreatment: "BEFORE_VAT",
      applicability: "LINE_LEVEL",
      deliveryTaxable: false,
      statutoryInvoiceReady,
      ...(statutoryReview ? { statutoryEvidenceSha256 } : {}),
      invoiceName: String(form.get("invoiceName") ?? ""),
      invoiceAddress: String(form.get("invoiceAddress") ?? ""),
      paymentTerms: String(form.get("paymentTerms") ?? ""),
      invoiceTaxId: String(form.get("invoiceTaxId") ?? "").trim() || undefined,
      invoiceCacNumber: String(form.get("invoiceCacNumber") ?? "").trim() || undefined,
    });
    if (!settings.success) {
      const field = invoiceFields.find(
        (entry) => entry.name === settings.error.issues[0]?.path[0],
      );
      invalid(
        field
          ? field.name === "invoiceTaxId" || field.name === "invoiceCacNumber"
            ? `${field.label} must be a verified identifier of 2–80 characters, ` +
              "without placeholders or line breaks."
            : `${field.label} must contain ${field.min}–${field.max} characters.`
          : "Review the financial settings.",
        field?.name ?? "invoiceName",
      );
      return;
    }
    const source = String(form.get("source") ?? "").trim();
    const approvalEvidence = String(form.get("approvalEvidence") ?? "").trim();
    if (source.length < 10 || source.length > 500) {
      invalid("Describe the approval source in 10–500 characters.", "source");
      return;
    }
    if (approvalEvidence.length < 20 || approvalEvidence.length > 1000) {
      invalid(
        "Record the management approval basis reported to the project coordinator " +
          "in 20–1,000 characters.",
        "approvalEvidence",
      );
      return;
    }
    if (
      statutoryReview &&
      (source === approvalSourceDefault || approvalEvidence === approvalEvidenceDefault)
    ) {
      invalid(
        "Replace the staging approval text with the actual signed statutory review reference and your attestation.",
        "approvalEvidence",
      );
      return;
    }
    const start = String(form.get("effectiveAt") ?? "").trim();
    if (statutoryReview && start !== "") {
      invalid(
        "Statutory review must take effect immediately; clear the scheduled date.",
        "effectiveAt",
      );
      return;
    }
    const immediate = start === "";
    if (
      !immediate &&
      (!lagosDateTime.safeParse(start).success ||
        Date.parse(`${start}:00+01:00`) <= submittedAt)
    ) {
      invalid(
        "Choose a future Lagos date and time, or leave it empty to apply on confirmation.",
        "effectiveAt",
      );
      return;
    }
    const expectedVersion = latest?.version ?? 0;
    setProposal({
      title: "Approve this financial policy?",
      description: statutoryReview
        ? statutoryInvoiceReady
          ? "This is the independent final statutory approval. Verify the same evidence, financial terms and legal identity recorded by the first approver. Existing snapshots remain unchanged. This does not activate payment providers."
          : "This records the reviewed statutory evidence but keeps statutory issuance blocked until a distinct authorized account completes final approval."
        : [
            "This records the management approval reported to the project coordinator for the staging operating policy.",
            "It does not certify statutory invoice readiness or authorise production financial operations.",
            previous.success && previous.data.statutoryInvoiceReady === true
              ? "A new ordinary approval will block statutory issuance until the new terms are independently reviewed."
              : "Existing transaction snapshots remain unchanged.",
          ].join(" "),
      facts: [
        ...invoiceFields.map(({ name, label }) => ({
          label,
          value: settings.data[name] ?? "Not supplied for staging",
        })),
        {
          label: "VAT",
          value: "7.5% only on standard-rated supplies; line-level classification",
        },
        { label: "Zero-rated / exempt", value: "Distinct categories; both have 0% VAT" },
        { label: "Discounts", value: "Allocated before VAT" },
        { label: "Rounding", value: "Half-up to nearest kobo per tax bucket/order" },
        { label: "Delivery", value: "Disabled" },
        {
          label: "Statutory readiness",
          value: statutoryInvoiceReady
            ? "Independent final approval requested"
            : "BLOCKED — separate legal/tax/NRS verification required",
        },
        ...(statutoryReview
          ? [{ label: "Statutory evidence SHA-256", value: statutoryEvidenceSha256 }]
          : []),
        {
          label: "Effective",
          value: immediate ? "On confirmation" : formatBusinessDate(`${start}:00+01:00`),
        },
        { label: "Approval source", value: source },
        { label: "Reported management approval basis", value: approvalEvidence },
        { label: "New version", value: String(expectedVersion + 1) },
      ],
      submit: async () => {
        if (flight.current) throw new PreflightError();
        flight.current = true;
        request.current?.abort();
        const controller = new AbortController();
        request.current = controller;
        let sent = false,
          marker: Exclude<FinancePolicyPending, "unknown"> | undefined;
        try {
          if (readFinancePolicyPending(owner, role))
            throw Error("Earlier approval needs reconciliation");
          const current = await fresh(controller.signal, true);
          if ((current.latest?.version ?? 0) !== expectedVersion)
            throw Error("Policy version changed");
          const body: FinanceInput = {
            kind: "FINANCE",
            expectedVersion,
            settings: settings.data,
            source,
            approvalEvidence,
            effectiveAt: immediate
              ? new Date().toISOString()
              : new Date(start + ":00+01:00").toISOString(),
          };
          if (!immediate && Date.parse(body.effectiveAt) <= Date.now())
            throw Error("Scheduled time has passed");
          const fingerprint = await financePolicyFingerprint(body);
          identity(controller.signal);
          marker = markFinancePolicyPending(owner, role, {
            expectedVersion,
            fingerprint,
          });
          setPending(marker);
          cancelDraftSubmission();
          sent = true;
          const saved = validateFinanceReceipt(
            (
              await apiRequest("/admin/policies", {
                method: "POST",
                csrf: true,
                body,
                signal: controller.signal,
              })
            ).data,
            body,
            owner,
          );
          identity(controller.signal);
          clearFinancePolicyPending(owner, role, marker.token);
          setSavedPolicy(saved);
          setPending(undefined);
          forgetDraft(
            draftKey(owner + ":" + role, "/admin/finance-policy", "finance-policy:1"),
          );
          setFormRevision((value) => value + 1);
          record.refresh();
        } catch (error) {
          if (!active.current || denied(error)) throw error;
          const rejected =
            error instanceof ApiError &&
            error.status >= 400 &&
            error.status < 500 &&
            ![408, 429].includes(error.status);
          if (!sent || rejected) {
            if (marker) clearFinancePolicyPending(owner, role, marker.token);
            setPending(readFinancePolicyPending(owner, role));
            setMessage(
              sent
                ? "The server rejected this approval. Refresh the policy before reviewing your draft again."
                : "No approval request was sent. Refresh the policy and review your draft.",
            );
            throw sent ? error : new PreflightError();
          }
          setPending(readFinancePolicyPending(owner, role));
          throw Error("Approval outcome uncertain");
        } finally {
          flight.current = false;
        }
      },
      onUncertain: () => setPending(readFinancePolicyPending(owner, role)),
      retryAfterRejection: false,
    });
  }
  return (
    <section className="finance-workspace" aria-label="Financial policy review">
      <div className="finance-toolbar">
        <p>Invoice settings and written accounting approval.</p>
        <button
          className="button secondary"
          disabled={record.loading || !!proposal || recovering}
          onClick={() => {
            record.refresh();
            refreshPermission();
          }}
        >
          Refresh financial policy
        </button>
      </div>
      <Feedback message={record.error ?? record.refreshError} />
      <Feedback message={message} />
      {success && (
        <section className="finance-success">
          <h2 id="finance-success-title" tabIndex={-1}>
            Financial policy recorded
          </h2>
          <Feedback message={success} tone="success" toast="Financial policy approved." />
        </section>
      )}
      {record.loading && <p role="status">Loading financial policy…</p>}
      {pending && (
        <section className="finance-recovery" aria-labelledby="finance-recovery-title">
          <h2 id="finance-recovery-title" tabIndex={-1}>
            Approval needs reconciliation
          </h2>
          <p>
            The outcome is uncertain. Another approval is blocked, including after reload.
            Current facts alone do not prove that the earlier request succeeded.
          </p>
          <button
            className="button secondary"
            disabled={recovering || !!proposal}
            onClick={() => void inspectRecovery()}
          >
            {recovering ? "Checking current policy…" : "Check current policy"}
          </button>
          <Feedback message={recoveryError} />
          {recovery && (
            <>
              <p>
                Checked {formatBusinessDate(recovery.evaluatedAt)}. Latest recorded
                version: {recovery.latest?.version ?? 0}.
              </p>
              <label className="finance-ack">
                <input
                  type="checkbox"
                  checked={acknowledged}
                  onChange={(e) => setAcknowledged(e.target.checked)}
                />
                I independently reconciled the earlier approval and verified that another
                change is appropriate.
              </label>
              <button
                className="button secondary"
                disabled={!acknowledged || !!proposal}
                onClick={() => {
                  try {
                    clearFinancePolicyPending(owner, role);
                    setPending(undefined);
                    setRecovery(undefined);
                    setAcknowledged(false);
                    record.refresh();
                  } catch {
                    setRecoveryError(
                      "Recovery storage is unavailable. The approval remains locked.",
                    );
                  }
                }}
              >
                Clear reconciled approval lock
              </button>
            </>
          )}
        </section>
      )}
      {record.data && !record.denied && (
        <>
          <CurrentPolicy state={record.data} />
          {!canApprove ? (
            <Feedback message="An active financial-policy approval permission is required to publish a version, including for Super Admin." />
          ) : (
            <form
              data-draft-key="finance-policy:1"
              key={formRevision}
              className="finance-form"
              noValidate
              onSubmit={(event) => {
                event.preventDefault();
                review(new FormData(event.currentTarget), new Date().getTime());
              }}
            >
              <fieldset disabled={disabled}>
                <legend>New approval</legend>
                <p>
                  This staging policy applies 7.5% VAT only to standard-rated supplies.
                  Zero-rated and exempt supplies remain distinct. Discounts are applied
                  before VAT, with half-up rounding to the nearest kobo.
                </p>
                <p className="finance-draft-source">
                  Form starts from the latest recorded version, which may be scheduled.
                  Refreshing retains your unsent draft.
                </p>
                <p>
                  For ordinary staging approval, use the trading identity only. For
                  statutory review, enter the verified registered legal name, address, Tax
                  ID and CAC number. Record the documented evidence hash below. Only
                  independent final approval in production can enable statutory issuance.
                </p>
                <div className="finance-fields">
                  {invoiceFields.map(({ name, label, min, max, optional }) => {
                    const Field =
                      name === "invoiceAddress" || name === "paymentTerms"
                        ? "textarea"
                        : "input";
                    return (
                      <div className="field" key={name}>
                        <label htmlFor={`finance-${name}`}>{label}</label>
                        <Field
                          id={`finance-${name}`}
                          name={name}
                          minLength={min}
                          maxLength={max}
                          required={!optional}
                          aria-invalid={invalidField === name}
                          aria-describedby={
                            invalidField === name ? "finance-validation" : undefined
                          }
                          defaultValue={
                            previous.success ? (previous.data[name] ?? "") : ""
                          }
                        />
                      </div>
                    );
                  })}
                  <div className="field">
                    <label htmlFor="finance-statutoryEvidenceSha256">
                      Statutory approval document SHA-256 (optional for ordinary approval)
                    </label>
                    <input
                      id="finance-statutoryEvidenceSha256"
                      name="statutoryEvidenceSha256"
                      maxLength={64}
                      autoComplete="off"
                      spellCheck={false}
                    />
                    <span className="field-hint">
                      Use the same verified document hash for both approvals. Keep the
                      document itself in approved private company storage.
                    </span>
                    <label className="finance-ack">
                      <input type="checkbox" name="statutoryInvoiceReady" />
                      Request independent final statutory approval
                    </label>
                    <span className="field-hint">
                      A prior effective evidence version and a distinct authorized owner
                      or accountant are required. Leave unchecked for the first review.
                    </span>
                  </div>
                  <div className="field">
                    <label htmlFor="finance-effectiveAt">
                      Effective date and time (Lagos time, optional)
                    </label>
                    <input
                      id="finance-effectiveAt"
                      name="effectiveAt"
                      aria-invalid={invalidField === "effectiveAt"}

                      type="datetime-local"
                      aria-describedby={
                        invalidField === "effectiveAt"
                          ? "finance-effective-help finance-validation"
                          : "finance-effective-help"
                      }
                    />
                    <span id="finance-effective-help" className="field-hint">
                      Leave empty to apply on confirmation, or schedule a future change.
                    </span>
                  </div>
                  <div className="field">
                    <label htmlFor="finance-source">Approval source</label>
                    <input
                      id="finance-source"
                      name="source"
                      defaultValue={approvalSourceDefault}
                      aria-invalid={invalidField === "source"}
                      aria-describedby={
                        invalidField === "source" ? "finance-validation" : undefined
                      }

                      required
                      minLength={10}
                      maxLength={500}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="finance-approvalEvidence">
                      Management approval basis (document reference required for statutory
                      review)
                    </label>
                    <textarea
                      id="finance-approvalEvidence"
                      name="approvalEvidence"
                      defaultValue={approvalEvidenceDefault}
                      aria-invalid={invalidField === "approvalEvidence"}
                      aria-describedby={
                        invalidField === "approvalEvidence"
                          ? "finance-validation"
                          : undefined
                      }

                      required
                      minLength={20}
                      maxLength={1000}
                    />
                  </div>
                </div>
                <div id="finance-validation">
                  <Feedback message={validation} />
                </div>
                <button ref={reviewButton} className="button">
                  Review financial approval
                </button>
              </fieldset>
            </form>
          )}
          <FinanceHistory history={record.data.history} />
        </>
      )}
      {proposal && (
        <MutationReview
          proposal={proposal}
          confirmLabel="Approve financial policy"
          onClose={() => {
            focusAfterReview.current = true;
            setProposal(null);
          }}
          onSuccess={() =>
            setSuccess(
              "Financial policy approved. Review its effective date in policy history.",
            )
          }
        />
      )}
    </section>
  );
}
export function FinancePolicy() {
  const session = useAccountSession();
  const [denied, setDenied] = useState(false);
  const profile = useResource(
    session && session.user.role !== "CUSTOMER" ? "/staff/profile" : null,
    parseOwnStaffProfile,
  );
  const identityMatches =
    profile.data?.id === session?.user.id && profile.data?.role === session?.user.role;
  const canApprove =
    identityMatches &&
    !profile.error &&
    !profile.refreshError &&
    !profile.refreshing &&
    !profile.loading &&
    profile.data?.status === "ACTIVE" &&
    !!profile.data?.capabilities.includes("FINANCE_POLICY_APPROVE");
  const canRead =
    identityMatches &&
    !profile.error &&
    !profile.refreshError &&
    !denied &&
    profile.data?.status === "ACTIVE" &&
    (session?.user.role === "SUPER_ADMIN" ||
      !!profile.data?.capabilities.includes("FINANCE_POLICY_APPROVE"));
  return (
    <div className="work-finance-policy">
      <h1>Financial policy</h1>
      <Feedback message={profile.error ?? profile.refreshError} />
      {profile.loading && <p role="status">Checking your financial-policy permission…</p>}
      {canRead ? (
        <FinanceEditor
          canApprove={canApprove}
          key={session!.user.id + ":" + session!.user.role}
          owner={session!.user.id}
          role={session!.user.role}
          refreshPermission={profile.refresh}
          onDenied={() => {
            redactFinancePolicyChanges();
            setDenied(true);
          }}
        />
      ) : (
        !profile.loading && (
          <>
            <Feedback message="Financial policy access requires an active approval permission. Super Admin can also read the history." />
            <button
              className="button secondary"
              onClick={() => {
                setDenied(false);
                profile.refresh();
              }}
            >
              Refresh permission
            </button>
          </>
        )
      )}
    </div>
  );
}
