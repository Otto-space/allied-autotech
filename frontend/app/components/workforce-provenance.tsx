"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { apiRequest } from "@/lib/api/client";
import "./workforce-accounts.css";
const base = "/staff/workforce/finance/provenance";
type Kind = "PAYMENT" | "INVOICE";
type RecordRow = {
  id: string;
  reference: string;
  reportingScope: string;
  status: string;
  exclusionReason?: string;
};
type Evidence = {
  id: string;
  checksumSha256: string;
  sizeBytes: number;
  verifiedAt: string | null;
  expiresAt: string;
  revokedAt: string | null;
};
type Decision = {
  id: string;
  decision: string;
  reviewerEmail: string;
  createdAt: string;
  rationale: string;
  recordVersion: number;
};
type Detail = {
  record: RecordRow;
  exclusionReason: string;
  latestDecisionId: string | null;
  recordVersion: number;
  history: Decision[];
  evidence: Evidence[];
  page: number;
  hasMore: boolean;
};
export function WorkforceProvenance() {
  const [kind, setKind] = useState<Kind>("PAYMENT"),
    [scope, setScope] = useState("UNCLASSIFIED"),
    [page, setPage] = useState(1);
  const [rows, setRows] = useState<RecordRow[]>([]),
    [hasMore, setHasMore] = useState(false),
    [selected, setSelected] = useState<string | null>(null),
    [detail, setDetail] = useState<Detail | null>(null),
    [historyPage, setHistoryPage] = useState(1);
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [loading, setLoading] = useState(false),
    [revision, setRevision] = useState(0),
    [evidenceId, setEvidenceId] = useState(""),
    [rationale, setRationale] = useState(""),
    [decision, setDecision] = useState("VERIFY"),
    [confirmed, setConfirmed] = useState(false),
    [file, setFile] = useState<File | null>(null);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    let active = true;
    const path = selected
      ? `${base}/records/${kind}/${selected}?page=${historyPage}`
      : `${base}/records?recordType=${kind}&scope=${scope}&page=${page}`;
    Promise.resolve()
      .then(() => {
        if (!active) return;
        setLoading(true);
        setError("");
        setDetail(null);
        setRows([]);
        return apiRequest<Detail | { items: RecordRow[]; hasMore: boolean }>(path);
      })
      .then((r) => {
        if (!active || !r) return;
        if (!r.data) throw Error("The review response is incomplete");
        if ("items" in r.data) {
          setRows(r.data.items);
          setHasMore(r.data.hasMore);
        } else {
          setDetail(r.data);
          setDecision(
            r.data.record.reportingScope === "VERIFIED_COMPANY" ? "REVERSE" : "VERIFY",
          );
          setConfirmed(false);
        }
      })
      .catch((e) => {
        if (active)
          setError(e instanceof Error ? e.message : "Review could not be loaded");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [kind, scope, page, selected, historyPage, revision]);
  const action = async (work: () => Promise<void>) => {
    setBusy(true);
    setError("");
    try {
      await work();
      setHistoryPage(1);
      setRevision((v) => v + 1);
      setConfirmed(false);
    } catch (e) {
      setError(
        `${e instanceof Error ? e.message : "Request failed"}. Refresh the record before retrying a changed decision.`,
      );
    } finally {
      setBusy(false);
    }
  };
  const upload = () =>
    action(async () => {
      if (!file || !selected) throw Error("Choose a file and record");
      if (file.size > 10485760) throw Error("Use a file no larger than 10 MB");
      const bytes = await file.arrayBuffer(),
        digest = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)))
          .map((n) => n.toString(16).padStart(2, "0"))
          .join("");
      const r = await apiRequest<{
        evidence: Evidence;
        upload: { url: string; headers: Record<string, string> };
      }>(base + "/evidence", {
        method: "POST",
        body: {
          recordType: kind,
          recordId: selected,
          checksumSha256: digest,
          sizeBytes: file.size,
          mimeType: file.type,
        },
      });
      if (!r.data) throw Error("The upload response is incomplete");
      const sent = await fetch(r.data.upload.url, {
        method: "PUT",
        headers: r.data.upload.headers,
        body: file,
        credentials: "omit",
      });
      if (!sent.ok) throw Error("Private evidence upload failed");
      await apiRequest(base + `/evidence/${r.data.evidence.id}/confirm`, {
        method: "POST",
        body: {},
      });
      setEvidenceId(r.data.evidence.id);
      setFile(null);
    });
  const submit = () =>
    action(async () => {
      if (!detail || !confirmed) throw Error("Confirm this specific decision");
      const evidence = detail.evidence.find((e) => e.id === evidenceId);
      if (!evidence) throw Error("Choose verified evidence");
      await apiRequest(base + "/decisions", {
        method: "POST",
        body: {
          recordType: kind,
          recordId: detail.record.id,
          commandId: crypto.randomUUID(),
          expectedDecisionId: detail.latestDecisionId,
          expectedScope: detail.record.reportingScope,
          decision,
          evidenceReference: evidence.id,
          evidenceSha256: evidence.checksumSha256,
          rationale,
        },
      });
      setRationale("");
    });
  return (
    <section className="workforce-accounts">
      <h1>Financial record review</h1>
      <Link href="/admin/workforce/finance?view=accounts">Back to Accounts</Link>
      <p>
        Company verification requires private evidence and an independent authorized
        review. The person who submits evidence cannot approve or reject it. A different
        reviewer must sign in; reversals and evidence revocation require the separately
        granted reversal duty and a reviewer other than the original decision-maker. This
        review does not certify bank settlement.
      </p>
      {error && <p role="alert">{error}</p>}
      <button type="button" disabled={busy} onClick={() => setRevision((v) => v + 1)}>
        Refresh / retry
      </button>
      {!selected && (
        <>
          <div className="waa-actions">
            <label>
              Record type{" "}
              <select
                value={kind}
                onChange={(e) => {
                  setKind(e.target.value as Kind);
                  setPage(1);
                }}
              >
                <option value="PAYMENT">Payments</option>
                <option value="INVOICE">Invoices</option>
              </select>
            </label>
            <label>
              Classification{" "}
              <select
                value={scope}
                onChange={(e) => {
                  setScope(e.target.value);
                  setPage(1);
                }}
              >
                {["UNCLASSIFIED", "VERIFIED_COMPANY", "SYNTHETIC_QA"].map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </label>
          </div>
          {loading ? (
            <p role="status">Loading records…</p>
          ) : !rows.length ? (
            <p>No records match these filters.</p>
          ) : (
            <ul>
              {rows.map((r) => (
                <li key={r.id}>
                  <button
                    type="button"
                    onClick={() => {
                      setSelected(r.id);
                      setHistoryPage(1);
                      setEvidenceId("");
                      setConfirmed(false);
                    }}
                  >
                    {r.reference}
                  </button>
                  <p>{r.exclusionReason}</p>
                </li>
              ))}
            </ul>
          )}
          <nav aria-label="Review record pages">
            <button
              disabled={page === 1 || loading}
              onClick={() => setPage((v) => v - 1)}
            >
              Previous
            </button>
            <span> Page {page} </span>
            <button disabled={!hasMore || loading} onClick={() => setPage((v) => v + 1)}>
              Next
            </button>
          </nav>
        </>
      )}
      {selected && (
        <>
          <button
            onClick={() => {
              setSelected(null);
              setDetail(null);
            }}
          >
            Back to records
          </button>
          {loading && <p role="status">Loading evidence and history…</p>}
          {detail && (
            <>
              <h2>{detail.record.reference}</h2>
              <p>{detail.exclusionReason}</p>
              <p>
                Classification: {detail.record.reportingScope}. Review version:{" "}
                {detail.recordVersion}.
              </p>
              {detail.record.reportingScope !== "SYNTHETIC_QA" && (
                <>
                  <h3>Private evidence</h3>
                  <label>
                    Evidence file (PDF, PNG or JPEG; maximum 10 MB)
                    <input
                      type="file"
                      accept="application/pdf,image/png,image/jpeg"
                      onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                    />
                  </label>
                  <button disabled={!file || busy} onClick={upload}>
                    Upload and verify evidence
                  </button>
                  <label>
                    Verified evidence{" "}
                    <select
                      value={evidenceId}
                      onChange={(e) => {
                        setEvidenceId(e.target.value);
                        setConfirmed(false);
                      }}
                    >
                      <option value="">Select evidence</option>
                      {detail.evidence.map((e) => (
                        <option
                          key={e.id}
                          value={e.id}
                          disabled={
                            !e.verifiedAt ||
                            !!e.revokedAt ||
                            Date.parse(e.expiresAt) <= now
                          }
                        >
                          {e.id} —{" "}
                          {e.revokedAt
                            ? "revoked"
                            : !e.verifiedAt
                              ? "awaiting verification"
                              : Date.parse(e.expiresAt) <= now
                                ? "expired"
                                : "verified"}
                        </option>
                      ))}
                    </select>
                  </label>
                  {detail.evidence.map((e) => (
                    <details key={e.id}>
                      <summary>Evidence {e.id}</summary>
                      <dl>
                        <dt>SHA-256</dt>
                        <dd style={{ overflowWrap: "anywhere" }}>{e.checksumSha256}</dd>
                        <dt>Bytes</dt>
                        <dd>{e.sizeBytes}</dd>
                        <dt>Expires</dt>
                        <dd>{e.expiresAt}</dd>
                      </dl>
                      {e.verifiedAt && !e.revokedAt && (
                        <a href={`/api/v1${base}/evidence/${e.id}/content`}>
                          Download private evidence
                        </a>
                      )}
                      <button
                        disabled={busy || !!e.revokedAt}
                        onClick={() => {
                          if (
                            window.confirm(
                              "Request evidence revocation? " +
                                "A separately authorized reviewer is required. " +
                                "Historical decisions remain unchanged.",
                            )
                          )
                            void action(async () => {
                              await apiRequest(base + `/evidence/${e.id}/revoke`, {
                                method: "POST",
                                body: {},
                              });
                            });
                        }}
                      >
                        Revoke evidence
                      </button>
                    </details>
                  ))}
                  <h3>Decision</h3>
                  <label>
                    Action{" "}
                    <select
                      value={decision}
                      onChange={(e) => {
                        setDecision(e.target.value);
                        setConfirmed(false);
                      }}
                    >
                      <option
                        value="VERIFY"
                        disabled={detail.record.reportingScope !== "UNCLASSIFIED"}
                      >
                        Verify company record
                      </option>
                      <option
                        value="REJECT"
                        disabled={detail.record.reportingScope !== "UNCLASSIFIED"}
                      >
                        Reject verification
                      </option>
                      <option
                        value="REVERSE"
                        disabled={detail.record.reportingScope !== "VERIFIED_COMPANY"}
                      >
                        Reverse verification
                      </option>
                    </select>
                  </label>
                  <label>
                    Rationale (at least 20 characters)
                    <textarea
                      value={rationale}
                      minLength={20}
                      maxLength={1000}
                      onChange={(e) => {
                        setRationale(e.target.value);
                        setConfirmed(false);
                      }}
                    />
                  </label>
                  <label>
                    <input
                      type="checkbox"
                      checked={confirmed}
                      onChange={(e) => setConfirmed(e.target.checked)}
                    />
                    I have reviewed this record and evidence and confirm the selected
                    decision.
                  </label>
                  <button
                    disabled={
                      busy ||
                      !confirmed ||
                      rationale.trim().length < 20 ||
                      !evidenceId ||
                      (decision === "REVERSE"
                        ? detail.record.reportingScope !== "VERIFIED_COMPANY"
                        : detail.record.reportingScope !== "UNCLASSIFIED")
                    }
                    onClick={submit}
                  >
                    {busy ? "Saving…" : "Save decision"}
                  </button>
                </>
              )}
              <h3>Decision history</h3>
              {!detail.history.length ? (
                <p>No decisions recorded.</p>
              ) : (
                <ol>
                  {detail.history.map((d) => (
                    <li key={d.id}>
                      <strong>{d.decision}</strong> — {d.reviewerEmail},{" "}
                      <time>{d.createdAt}</time>
                      <p>{d.rationale}</p>
                    </li>
                  ))}
                </ol>
              )}
              <nav aria-label="Evidence and decision history pages">
                <button
                  disabled={historyPage === 1 || loading}
                  onClick={() => setHistoryPage((v) => v - 1)}
                >
                  Previous history
                </button>
                <span> Page {historyPage} </span>
                <button
                  disabled={!detail.hasMore || loading}
                  onClick={() => setHistoryPage((v) => v + 1)}
                >
                  Next history
                </button>
              </nav>
            </>
          )}
        </>
      )}
    </section>
  );
}
