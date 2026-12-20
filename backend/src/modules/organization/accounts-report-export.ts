import PDFDocument from "pdfkit";
import { fileURLToPath } from "node:url";
import { companyIdentity } from "../../config/company-identity.js";
import type { AccountsQuery, AccountsResult } from "./accounts-report.schemas.js";

export function decimalKobo(value: string) {
  const amount = BigInt(value);
  const absolute = amount < 0n ? -amount : amount;
  return `${amount < 0n ? "-" : ""}${absolute / 100n}.${(absolute % 100n).toString().padStart(2, "0")}`;
}

export function csvCell(value: string, trustedNumber = false) {
  const cleaned = value.replace(/\0/g, "");
  const safe =
    !trustedNumber && (/^[\s\p{Cf}]*[=+\-@]/u.test(cleaned) || /^[\t\r\n]/.test(cleaned))
      ? "'" + cleaned
      : cleaned;
  return '"' + safe.replace(/"/g, '""') + '"';
}

export function accountsCsv(report: AccountsResult) {
  const { columns, rows, totals } = report;
  const records = [
    ["Record type", ...columns.map((column) => column.label)]
      .map((value) => csvCell(value))
      .join(","),
    ...[
      ...rows.map((row) => ({ row, type: "Record" })),
      ...totals.map((row) => ({ row, type: "Total" })),
    ].map(({ row, type }) =>
      [
        csvCell(type),
        ...columns.map(({ key, money }) => {
          const value = row[key];
          return csvCell(
            value != null && money ? decimalKobo(value) : (value ?? ""),
            !!money,
          );
        }),
      ].join(","),
    ),
  ];
  return "\uFEFF" + records.join("\r\n") + "\r\n";
}

export function accountsPdf(
  report: AccountsResult,
  query: AccountsQuery,
  actor: string,
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const pdf = new PDFDocument({
      margin: 42,
      size: "A4",
      bufferPages: true,
      info: {
        Title: report.title,
        Author: companyIdentity.legalName,
        Creator: companyIdentity.tradingName,
      },
    });
    pdf.registerFont(
      "Report",
      fileURLToPath(
        new URL("../../../assets/fonts/Quicksand-Regular.ttf", import.meta.url),
      ),
    );
    pdf.registerFont(
      "Report Bold",
      fileURLToPath(new URL("../../../assets/fonts/Quicksand-Bold.ttf", import.meta.url)),
    );
    const chunks: Buffer[] = [];
    pdf.on("data", (chunk: Buffer) => chunks.push(chunk));
    pdf.on("end", () => resolve(Buffer.concat(chunks)));
    pdf.on("error", reject);
    const clean = (value: string) => value.replace(/[\p{Cc}\p{Cf}]/gu, " ").trim();
    const line = (value: string) => pdf.text(clean(value));
    pdf.font("Report Bold").fontSize(14).fillColor("#DC2626");
    line(companyIdentity.tradingName);
    pdf.font("Report").fontSize(9).fillColor("#101419");
    line(`${companyIdentity.legalName} | CAC ${companyIdentity.cacNumber}`);
    line(companyIdentity.registeredAddress);
    pdf.moveDown();
    pdf.font("Report Bold").fontSize(20);
    line(report.title);
    pdf.font("Report").fontSize(9);
    line(`Reporting period: ${query.from} to ${query.to} (Africa/Lagos)`);
    line(
      `Generated: ${new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Lagos", dateStyle: "medium", timeStyle: "long" }).format(new Date(report.generatedAt))}`,
    );
    line(`Prepared for: ${actor}`);
    if (query.q) line(`Search: ${query.q}`);
    if (query.provider) line(`Provider: ${query.provider}`);
    if (query.status) line(`Status: ${query.status}`);
    for (const exclusion of report.exclusions) line(exclusion);
    pdf.moveDown();
    for (const [index, row] of [...report.totals, ...report.rows].entries()) {
      if (pdf.y > 675) pdf.addPage();
      pdf.font("Report Bold").fontSize(11);
      line(
        index < report.totals.length
          ? `Totals | ${row["currency"]}`
          : (row["reference"] ?? row["activity"] ?? row["category"] ?? report.title),
      );
      pdf.font("Report").fontSize(9);
      for (const column of report.columns) {
        const value = row[column.key];
        if (value)
          line(
            `${column.label}: ${column.money ? `${row["currency"] ?? ""} ${decimalKobo(value)}` : value}`,
          );
      }
      pdf.moveDown();
    }
    if (!report.rows.length) line("No records matched this report.");
    const pages = pdf.bufferedPageRange();
    for (let index = pages.start; index < pages.start + pages.count; index++) {
      pdf.switchToPage(index);
      pdf
        .font("Report")
        .fontSize(8)
        .text(`Allied AutoTech | Page ${index + 1} of ${pages.count}`, 42, 800, {
          lineBreak: false,
        });
    }
    pdf.end();
  });
}
