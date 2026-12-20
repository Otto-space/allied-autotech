"use client";

import { useState } from "react";
import Link from "next/link";
import { z } from "zod";
import { useResource } from "@/lib/api/use-resource";
import { workforceReadGuard } from "@/lib/workforce-invalidation";
import "./workforce-accounts.css";

const path = "/staff/workforce/finance/accounts";
const sections = [
  "Overview",
  "Transactions",
  "Invoices",
  "Payments",
  "Outstanding",
  "Refunds",
  "Reports",
] as const;
const reports = [
  ["transactions", "Financial transactions"],
  ["invoices", "Invoice register"],
  ["payments", "Payment register"],
  ["outstanding", "Outstanding balances"],
  ["refunds", "Refund register"],
  ["tax", "Recorded VAT summary"],
  ["statement", "Customer invoice statement"],
] as const;
const rowSchema = z.record(z.string(), z.string().nullable());
const schema = z.object({
  title: z.string(),
  generatedAt: z.iso.datetime(),
  columns: z.array(
    z.object({ key: z.string(), label: z.string(), money: z.boolean().optional() }),
  ),
  rows: z.array(rowSchema),
  totals: z.array(rowSchema),
  count: z.number().int().nonnegative(),
  exclusions: z.array(z.string()),
});
const parse = (value: unknown) => schema.parse(value);
const businessDay = (value: Date) =>
  new Date(value.getTime() + 3_600_000).toISOString().slice(0, 10);
const statuses: Record<string, string[]> = {
  transactions: [
    "INITIALIZED",
    "PENDING",
    "PROCESSING",
    "SUCCESSFUL",
    "FAILED",
    "ABANDONED",
    "CANCELLED",
  ],
  payments: [
    "REQUIRES_PAYMENT",
    "PROCESSING",
    "REQUIRES_REVIEW",
    "SUCCEEDED",
    "CANCELLED",
    "EXPIRED",
  ],
  refunds: [
    "REQUESTED",
    "APPROVED",
    "PENDING",
    "PROCESSING",
    "NEEDS_ATTENTION",
    "SUCCEEDED",
    "FAILED",
    "CANCELLED",
  ],
  invoices: ["ISSUED", "PAID", "VOID"],
  outstanding: ["ISSUED", "PAID"],
};
const pageSize = 25;
const zero = BigInt(0);
const koboPerNaira = BigInt(100);

function showValue(key: string, value: string | null | undefined, money?: boolean) {
  if (value == null) return "Not recorded";
  if (money && /^-?\d+$/.test(value)) {
    const amount = BigInt(value);
    const absolute = amount < zero ? -amount : amount;
    return `${amount < zero ? "-" : ""}${(absolute / koboPerNaira).toLocaleString("en-NG")}.${(absolute % koboPerNaira).toString().padStart(2, "0")}`;
  }
  return [
    "status",
    "verification",
    "reconciliation",
    "authorization",
    "paymentStatus",
  ].includes(key)
    ? value
        .toLowerCase()
        .replaceAll("_", " ")
        .replace(/^./, (letter) => letter.toUpperCase())
    : value;
}

export function WorkforceAccounts({
  canReviewProvenance = false,
}: { canReviewProvenance?: boolean } = {}) {
  const [section, setSection] = useState<(typeof sections)[number]>("Overview");
  const [report, setReport] = useState<string>("transactions");
  const [filters, setFilters] = useState(() => {
    const today = businessDay(new Date());
    return {
      from: today.slice(0, 7) + "-01",
      to: today,
      q: "",
      provider: "",
      status: "",
    };
  });
  const [page, setPage] = useState(1);
  const [downloadError, setDownloadError] = useState("");
  const [downloading, setDownloading] = useState(false);
  const selected = section === "Reports" ? report : section.toLowerCase();
  const params = new URLSearchParams({
    section: selected,
    from: filters.from,
    to: filters.to,
    page: String(page),
  });
  const providerAvailable = ["transactions", "payments", "refunds"].includes(selected);
  if (filters.q && (selected !== "statement" || section === "Reports"))
    params.set("q", filters.q);
  if (filters.provider && providerAvailable) params.set("provider", filters.provider);
  if (filters.status && statuses[selected]) params.set("status", filters.status);
  const needsReference = selected === "statement" && !filters.q;
  const resource = useResource(needsReference ? null : `${path}?${params}`, parse);
  const error = resource.error || resource.refreshError;
  const data =
    !needsReference && !resource.loading && !resource.refreshing && !error
      ? resource.data
      : undefined;

  async function download(format: "csv" | "pdf", invoice?: string) {
    const query = new URLSearchParams(params);
    if (invoice) query.set("invoice", invoice);

    setDownloadError("");
    setDownloading(true);
    const requestPath = `${path}/${format}?${query}`;
    const guard = workforceReadGuard(requestPath);
    try {
      const response = await fetch(`/api/v1${requestPath}`, {
        credentials: "same-origin",
        cache: "no-store",
        signal: guard?.signal,
      });
      const type = format === "csv" ? "text/csv" : "application/pdf";
      if (!response.ok || !response.headers.get("content-type")?.startsWith(type))
        throw new Error("Download unavailable");
      const blob = await response.blob();
      if (guard?.signal.aborted) return;
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = invoice
        ? `invoice-${invoice.replace(/[^a-z0-9_-]/gi, "-")}.pdf`
        : `allied-${selected}-${filters.from}-${filters.to}.${format}`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      if (!guard?.signal.aborted)
        setDownloadError(
          "The download could not be completed. Check your access and try again.",
        );
    } finally {
      setDownloading(false);
    }
  }

  const overviewTotals = new Map<
    string,
    { label: string; currency: string; amount: bigint; count: bigint }
  >();
  if (data && selected === "overview") {
    for (const row of data.totals) {
      const label = row.activity ?? "";
      const currency = row.currency ?? "";
      overviewTotals.set(`${label}-${currency}`, {
        label,
        currency,
        amount: BigInt(row.amountKobo ?? "0"),
        count: BigInt(row.count ?? "0"),
      });
    }
  }
  const visible = data?.columns.filter(
    ({ key }) =>
      selected === "overview" ||
      selected === "tax" ||
      [
        "reference",
        "date",
        "customer",
        "status",
        "currency",
        "amountKobo",
        "grossKobo",
        "balanceKobo",
        "requestedKobo",
      ].includes(key),
  );
  return (
    <section className="workforce-accounts">
      <header className="waa-heading">
        {canReviewProvenance && (
          <Link href="/admin/workforce/finance?view=provenance">
            Review financial provenance
          </Link>
        )}
        <div>
          <h1>Accounts</h1>
          <p>Review verified company activity in your permitted branches.</p>
        </div>
        <Link className="button secondary" href="/admin/workforce/finance">
          Operational payment records
        </Link>
      </header>
      <nav aria-label="Accounts sections" className="waa-sections">
        {sections.map((name) => (
          <button
            type="button"
            key={name}
            aria-current={section === name ? "page" : undefined}
            onClick={() => {
              setSection(name);
              setPage(1);
              setDownloadError("");
              setFilters((previous) => ({
                ...previous,
                q: "",
                provider: "",
                status: "",
              }));
            }}
          >
            {name}
          </button>
        ))}
      </nav>
      <form
        className="waa-filters"
        key={selected}
        onSubmit={(event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          setFilters({
            from: String(form.get("from")),
            to: String(form.get("to")),
            q: String(form.get("q") ?? "").trim(),
            provider: String(form.get("provider") ?? ""),
            status: String(form.get("status") ?? ""),
          });
          setPage(1);
          setDownloadError("");
        }}
      >
        {section === "Reports" && (
          <label>
            Report
            <select
              value={report}
              onChange={(event) => {
                setReport(event.target.value);
                setPage(1);
                setFilters((previous) => ({
                  ...previous,
                  q: "",
                  provider: "",
                  status: "",
                }));
              }}
            >
              {reports.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        )}
        <label>
          From (Lagos)
          <input type="date" name="from" defaultValue={filters.from} required />
        </label>
        <label>
          To (Lagos)
          <input type="date" name="to" defaultValue={filters.to} required />
        </label>
        <label>
          {selected === "statement" ? "Exact invoice reference" : "Search records"}
          <input
            type="search"
            name="q"
            defaultValue={filters.q}
            maxLength={100}
            required={selected === "statement"}
          />
        </label>
        {statuses[selected] && (
          <label>
            Status
            <select name="status" defaultValue={filters.status}>
              <option value="">All statuses</option>
              {statuses[selected].map((status) => (
                <option value={status} key={status}>
                  {showValue("status", status)}
                </option>
              ))}
            </select>
          </label>
        )}
        {providerAvailable && (
          <label>
            Provider
            <select name="provider" defaultValue={filters.provider}>
              <option value="">All providers</option>
              <option value="PAYSTACK">Paystack</option>
              <option value="MONNIFY">Monnify</option>
              <option value="MANUAL">Manual</option>
            </select>
          </label>
        )}
        <button className="button primary" type="submit">
          Apply filters
        </button>
      </form>
      {needsReference && (
        <p>Enter an invoice reference to view its customer statement.</p>
      )}
      {!needsReference && !data && !error && (
        <p role="status">Loading Accounts records…</p>
      )}
      {error && (
        <div role="alert">
          <p>{error}</p>
          <button className="button secondary" type="button" onClick={resource.refresh}>
            Retry
          </button>
        </div>
      )}
      {data && (
        <section className="waa-results" aria-label={data.title}>
          <div className="waa-heading">
            <h2>{data.title}</h2>
            {section === "Reports" && (
              <div className="waa-actions">
                <button
                  className="button secondary"
                  type="button"
                  disabled={downloading}
                  onClick={() => void download("csv")}
                >
                  Download CSV
                </button>
                <button
                  className="button secondary"
                  type="button"
                  disabled={downloading}
                  onClick={() => void download("pdf")}
                >
                  Download PDF
                </button>
              </div>
            )}
          </div>
          {downloadError && <p role="alert">{downloadError}</p>}
          {data.exclusions.map((message) => (
            <p key={message}>{message}</p>
          ))}
          {selected === "overview" && (
            <dl className="waa-metrics">
              <div>
                <dt>Bank receipts</dt>
                <dd>Evidence unavailable</dd>
              </div>
              {[...overviewTotals.entries()].map(([key, total]) => (
                <div key={key}>
                  <dt>{total.label}</dt>
                  <dd>
                    {[
                      "Open financial exceptions",
                      "Failed payment attempts",
                      "Invoice credits needing verification",
                    ].includes(total.label)
                      ? total.count.toLocaleString("en-NG")
                      : `${total.currency} ${showValue("amountKobo", total.amount.toString(), true)}`}
                  </dd>
                </div>
              ))}
            </dl>
          )}
          {data.count === 0 || data.rows.length === 0 ? (
            <p>No records match these filters.</p>
          ) : (
            <div
              className="waa-table"
              role="region"
              tabIndex={0}
              aria-label={data.title + " table"}
            >
              <table>
                <thead>
                  <tr>
                    {visible?.map(({ key, label }) => (
                      <th key={key} scope="col">
                        {label}
                      </th>
                    ))}
                    <th scope="col">Details</th>
                  </tr>
                </thead>
                <tbody>
                  {data.rows.map((row, index) => (
                    <tr key={`${params}-${index}`}>
                      {visible?.map(({ key, money }) => (
                        <td key={key}>{showValue(key, row[key], money)}</td>
                      ))}
                      <td>
                        <details>
                          <summary>
                            {row.reference ? `View ${row.reference}` : "View details"}
                          </summary>
                          <dl>
                            {data.columns.map(({ key, label, money }) => (
                              <div key={key}>
                                <dt>{label}</dt>
                                <dd>{showValue(key, row[key], money)}</dd>
                              </div>
                            ))}
                          </dl>
                          {["invoices", "outstanding", "statement"].includes(selected) &&
                            row.reference &&
                            row.invoicePdf === "available" && (
                              <button
                                type="button"
                                className="button secondary"
                                disabled={downloading}
                                onClick={() => void download("pdf", row.reference!)}
                              >
                                Download invoice PDF
                              </button>
                            )}
                        </details>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {selected !== "overview" && data.totals.length > 0 && (
            <details>
              <summary>Totals across matching records</summary>
              {data.totals.map((row) => (
                <dl key={row.currency}>
                  <dt>Currency</dt>
                  <dd>{row.currency}</dd>
                  {data.columns
                    .filter((column) => column.money)
                    .map(({ key, label }) => (
                      <div key={key}>
                        <dt>{label}</dt>
                        <dd>{showValue(key, row[key], true)}</dd>
                      </div>
                    ))}
                </dl>
              ))}
            </details>
          )}
          {data.count > pageSize && (
            <nav className="waa-actions" aria-label="Accounts pagination">
              <button
                className="button secondary"
                type="button"
                disabled={page === 1}
                onClick={() => setPage((value) => value - 1)}
              >
                Previous
              </button>
              <span>
                Page {page} of {Math.ceil(data.count / pageSize)}
              </span>
              <button
                className="button secondary"
                type="button"
                disabled={page * pageSize >= data.count}
                onClick={() => setPage((value) => value + 1)}
              >
                Next
              </button>
            </nav>
          )}
        </section>
      )}
    </section>
  );
}
